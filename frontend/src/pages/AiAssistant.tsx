import { useState, useRef, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { chatAPI, generateSessionId, getWSUrl, getAccessToken } from '../lib/api'
import { useAccess } from '../lib/features'
import { useAuthStore } from '../store'
import { useSpeechRecognition } from '../hooks/useSpeechRecognition'
import { clsx } from 'clsx'

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  agent?: string
  confidence?: number
  loading?: boolean
}

/** Sent when this month's questions are used up. Nothing is spent until the user agrees. */
interface CreditOffer {
  message: string
  credit_balance: number
  messages_per_credit: number
}

const SUGGESTIONS = [
  'What are my rights if I receive a cheque bounce notice?',
  'How do I file an FIR if police refuse to register it?',
  'My builder delayed possession by 2 years. What can I do under RERA?',
  'Explain Section 498A of IPC',
  'How do I draft a legal notice for property dispute?',
  'What documents do I need for a mutual consent divorce?',
]

const WELCOME: Message = {
  id: 'welcome',
  role: 'assistant',
  content: 'Namaste! I am Lawgic AI, your Indian legal assistant powered by Claude AI and a 6-agent system. I can help you with case analysis, legal research, document drafting, lawyer matching, and translation across 22 Indian languages. What legal matter can I assist you with today?',
  agent: 'Lawgic AI',
}

export default function AiAssistant() {
  const [messages, setMessages] = useState<Message[]>([WELCOME])
  const [input, setInput] = useState('')
  const [connected, setConnected] = useState(false)
  const [offer, setOffer] = useState<CreditOffer | null>(null)
  const queryClient = useQueryClient()
  const paidLeft = useAccess().access?.chat_messages_left ?? 0
  // Kept for this browser tab only, and per account, so a reload keeps the conversation
  // but nothing is left behind on a shared computer once the tab is closed.
  const isExplorer = useAuthStore((s) => s.user?.user_type === 'explorer')
  const storageKey = `lawgic-chat-${useAuthStore((s) => s.user?.id)}`
  const [sessionId, setSessionId] = useState(() => sessionStorage.getItem(storageKey) || generateSessionId())

  useEffect(() => {
    let cancelled = false
    if (sessionStorage.getItem(storageKey) === sessionId) {
      chatAPI.history(sessionId).then((past: any[]) => {
        if (cancelled || past.length === 0) return
        const earlier = past.map((m): Message => ({
          id: `past-${m.id}`, role: m.role, content: m.content,
          agent: m.agent_used ?? undefined, confidence: m.confidence_score ?? undefined,
        }))
        setMessages((prev) => [WELCOME, ...earlier, ...prev.filter((m) => m.id !== 'welcome')])
      }).catch(() => { /* the chat still works without its history */ })
    }
    sessionStorage.setItem(storageKey, sessionId)
    return () => { cancelled = true }
  }, [sessionId, storageKey])

  function newChat() {
    setMessages([WELCOME])
    setOffer(null)
    setSessionId(generateSessionId())
  }

  const wsRef = useRef<WebSocket | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const baseInputRef = useRef('')
  const { listening, start, stop, supported: micSupported } = useSpeechRecognition((r) => {
    const combined = (baseInputRef.current ? baseInputRef.current + ' ' : '') + r.transcript
    setInput(combined)
    if (r.isFinal) baseInputRef.current = combined
  })
  function toggleMic() {
    if (listening) { stop(); return }
    baseInputRef.current = input
    start()
  }
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const scrollToBottom = () => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  useEffect(() => {
    scrollToBottom()
  }, [messages, offer])

  const reconnectAttemptsRef = useRef(0)
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const unmountedRef = useRef(false)

  const connectWS = useCallback(() => {
    const token = getAccessToken()
    if (!token) return

    const ws = new WebSocket(getWSUrl(sessionId, token))
    wsRef.current = ws

    ws.onopen = () => {
      reconnectAttemptsRef.current = 0
      setConnected(true)
    }
    ws.onclose = () => {
      if (wsRef.current !== ws) return // replaced by a new chat's connection
      setConnected(false)
      // A bubble left mid-stream from the dropped connection will never resolve on its
      // own — mark it so the user isn't staring at a permanent typing indicator.
      setMessages((prev) =>
        prev.map((m) =>
          m.loading
            ? { ...m, loading: false, content: m.content ? `${m.content}\n\n_(connection dropped — response incomplete)_` : 'Connection dropped before a response came through. Please try again.' }
            : m
        )
      )
      if (unmountedRef.current) return
      // Exponential backoff (1s, 2s, 4s ... capped at 30s) instead of a flat 3s retry
      // forever — a real outage shouldn't have the client hammering the server.
      const delay = Math.min(1000 * 2 ** reconnectAttemptsRef.current, 30000)
      reconnectAttemptsRef.current += 1
      reconnectTimeoutRef.current = setTimeout(connectWS, delay)
    }

    ws.onmessage = (evt) => {
      if (wsRef.current !== ws) return
      const data = JSON.parse(evt.data)

      if (data.type === 'typing') {
        setMessages((prev) => {
          const last = prev[prev.length - 1]
          if (last?.loading) return prev
          return [...prev, { id: Date.now().toString(), role: 'assistant', content: '', loading: true }]
        })
      } else if (data.type === 'token') {
        setMessages((prev) => {
          const last = prev[prev.length - 1]
          if (last?.loading || last?.role === 'assistant') {
            return prev.map((m, i) =>
              i === prev.length - 1 ? { ...m, content: m.content + data.content, loading: false } : m
            )
          }
          return prev
        })
      } else if (data.type === 'done') {
        setMessages((prev) =>
          prev.map((m, i) =>
            i === prev.length - 1
              ? { ...m, loading: false, agent: data.agent, confidence: data.confidence_score }
              : m
          )
        )
        queryClient.invalidateQueries({ queryKey: ['access-status'] })
      } else if (data.type === 'error') {
        queryClient.invalidateQueries({ queryKey: ['access-status'] })
        if (data.offer) {
          setOffer(data.offer)
          return
        }
        setMessages((prev) => {
          const filtered = prev.filter((m) => !m.loading)
          return [...filtered, { id: Date.now().toString(), role: 'assistant', content: `Error: ${data.content}` }]
        })
      }
    }
  }, [sessionId, queryClient])

  useEffect(() => {
    unmountedRef.current = false
    connectWS()
    return () => {
      unmountedRef.current = true
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current)
      wsRef.current?.close()
    }
  }, [connectWS])

  function sendMessage() {
    const text = input.trim()
    if (!text || !connected) return
    if (isExplorer) {
      window.dispatchEvent(new Event('lawgic:access-pending'))
      return
    }

    setOffer(null)
    setMessages((prev) => [...prev, { id: Date.now().toString(), role: 'user', content: text }])
    wsRef.current?.send(JSON.stringify({ message: text }))
    setInput('')
    inputRef.current?.focus()
  }

  function acceptOffer() {
    if (!offer || !connected) return
    wsRef.current?.send(JSON.stringify({ message: offer.message, use_credit: true }))
    setOffer(null)
    inputRef.current?.focus()
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-5rem-var(--banner-h))] max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        <div>
          <h1 className="font-serif text-2xl font-bold text-white">AI Legal Assistant</h1>
          <p className="text-gray-500 text-sm">6-agent system · Specialized in Indian law</p>
        </div>
        <div className="flex items-center gap-3">
          {messages.length > 1 && (
            <button onClick={newChat} className="text-xs text-gray-400 hover:text-white transition-colors">New chat</button>
          )}
        <div className={clsx('flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full', connected ? 'bg-green-950 text-green-400' : 'bg-zinc-800 text-gray-500')}>
          <span className={clsx('w-1.5 h-1.5 rounded-full', connected ? 'bg-green-500 animate-pulse' : 'bg-gray-600')} />
          {connected ? 'Live' : 'Connecting...'}
        </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 pb-4">
        {messages.map((msg) => (
          <div key={msg.id} className={clsx('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={clsx('max-w-[80%]', msg.role === 'user' ? 'items-end' : 'items-start', 'flex flex-col gap-1')}>
              {msg.role === 'assistant' && msg.agent && (
                <span className="text-xs text-gray-600 ml-1">{msg.agent}</span>
              )}
              <div
                className={clsx(
                  'rounded-2xl px-4 py-3 text-sm leading-relaxed',
                  msg.role === 'user'
                    ? 'bg-white text-black rounded-br-sm'
                    : 'bg-zinc-900 border border-zinc-800 text-gray-200 rounded-bl-sm'
                )}
              >
                {msg.loading ? (
                  <span className="flex gap-1 items-center h-5">
                    <span className="w-1.5 h-1.5 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </span>
                ) : (
                  <span className="whitespace-pre-wrap">{msg.content}</span>
                )}
              </div>
              {msg.confidence !== undefined && (
                <span className="text-xs text-gray-700 ml-1">
                  Confidence: {Math.round(msg.confidence * 100)}%
                </span>
              )}
            </div>
          </div>
        ))}
        {offer && (
          <div role="status" className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4 text-sm">
            <p className="text-white font-semibold">You've used this month's questions</p>
            <p className="text-gray-400 mt-1">
              1 credit gives you {offer.messages_per_credit} more messages, and they don't expire.{' '}
              {offer.credit_balance > 0
                ? `You have ${offer.credit_balance} credit${offer.credit_balance === 1 ? '' : 's'}.`
                : 'You have no credits left.'}
            </p>
            <div className="flex flex-wrap gap-2 mt-3">
              {offer.credit_balance > 0 ? (
                <button
                  onClick={acceptOffer}
                  disabled={!connected}
                  className="bg-white text-black text-xs font-semibold px-4 py-2 rounded-xl hover:bg-gray-100 transition-colors disabled:opacity-40"
                >
                  Use 1 credit and send
                </button>
              ) : (
                <Link to="/access-pending" className="bg-white text-black text-xs font-semibold px-4 py-2 rounded-xl hover:bg-gray-100 transition-colors">
                  Buy credits
                </Link>
              )}
              <Link to="/pricing" className="bg-zinc-800 text-white text-xs font-semibold px-4 py-2 rounded-xl hover:bg-zinc-700 transition-colors">
                See plans
              </Link>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Suggestions */}
      {messages.length <= 1 && (
        <div className="flex-shrink-0 mb-3">
          <p className="text-xs text-gray-600 mb-2">Try asking:</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => setInput(s)}
                className="text-xs bg-zinc-900 border border-zinc-800 text-gray-400 px-3 py-1.5 rounded-full hover:border-zinc-600 hover:text-white transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {paidLeft > 0 && (
        <p className="flex-shrink-0 text-xs text-gray-500 mb-2">
          {paidLeft} paid message{paidLeft === 1 ? '' : 's'} left, used after your monthly questions
        </p>
      )}

      {/* Input */}
      <div className="flex-shrink-0 bg-zinc-900 border border-zinc-800 rounded-2xl p-3 flex gap-2 items-end">
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about your legal matter... (Enter to send)"
          rows={1}
          className="flex-1 bg-transparent text-white text-sm resize-none outline-none placeholder-gray-600 max-h-32"
          style={{ minHeight: '24px' }}
        />
        {micSupported && (
          <button
            onClick={toggleMic}
            title={listening ? 'Stop dictating' : 'Speak instead of typing'}
            aria-pressed={listening}
            aria-label={listening ? 'Stop dictating' : 'Speak instead of typing'}
            className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm flex-shrink-0 transition-colors ${
              listening ? 'bg-red-600 text-white animate-pulse' : 'bg-zinc-800 text-gray-300 hover:bg-zinc-700'
            }`}
          >
            🎤
            <span className="sr-only" aria-live="polite">{listening ? 'Listening' : ''}</span>
          </button>
        )}
        <button
          onClick={sendMessage}
          disabled={!input.trim() || !connected}
          className="bg-white text-black text-xs font-semibold px-4 py-2 rounded-xl hover:bg-gray-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
        >
          Send
        </button>
      </div>
    </div>
  )
}
