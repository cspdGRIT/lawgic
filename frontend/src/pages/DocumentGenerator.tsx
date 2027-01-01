import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { documentsAPI, getSSEUrl, getAccessToken } from '../lib/api'
import { readEvents } from '../lib/sse'
import { formatDate } from '../lib/utils'
import LawUpdateNotice from '../components/LawUpdateNotice'

function isLongField(field: string): boolean {
  return field.includes('fact') || field.includes('detail') || field.includes('ground') || field.includes('description')
}

// jsPDF's bundle drags in html2canvas + DOMPurify (its optional HTML-rendering
// plugin, ~180KB gzipped) even though only the plain-text API below is used — not
// worth paying for on every visit to this page, so it's dynamically imported only
// at the moment someone actually clicks a download button, not at route load.
async function downloadPdf(content: string, title: string) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const marginX = 20
  const marginTop = 20
  const marginBottom = 20
  const pageHeight = doc.internal.pageSize.getHeight()
  const pageWidth = doc.internal.pageSize.getWidth()
  const usableWidth = pageWidth - marginX * 2
  const lineHeight = 5.5

  doc.setFont('times', 'normal')
  doc.setFontSize(11)

  let y = marginTop
  const paragraphs = content.split('\n')
  for (const paragraph of paragraphs) {
    const lines = paragraph.length ? doc.splitTextToSize(paragraph, usableWidth) : ['']
    for (const line of lines) {
      if (y > pageHeight - marginBottom) {
        doc.addPage()
        y = marginTop
      }
      doc.text(line, marginX, y)
      y += lineHeight
    }
  }

  doc.save(`${title.replace(/[^a-z0-9]+/gi, '_')}.pdf`)
}

type Step = 1 | 2 | 3

const CATEGORIES = ['All', 'Criminal', 'Civil', 'Family', 'Property', 'Consumer', 'Corporate', 'Constitutional']

function getTemplateCategory(id: string): string {
  if (['bail_application', 'anticipatory_bail', 'fir_complaint', 'vakalatnama'].includes(id)) return 'Criminal'
  if (['rental_agreement', 'sale_deed', 'leave_license', 'agreement_to_sell'].includes(id)) return 'Property'
  if (['divorce_mutual', 'divorce_contested', 'child_custody'].includes(id)) return 'Family'
  if (['consumer_complaint', 'rera_complaint'].includes(id)) return 'Consumer'
  if (['nda', 'employment_contract', 'mou', 'partnership_deed', 'general_poa'].includes(id)) return 'Corporate'
  if (['writ_habeas_corpus', 'writ_mandamus', 'pil', 'writ_certiorari'].includes(id)) return 'Constitutional'
  return 'Civil'
}

export default function DocumentGenerator() {
  const qc = useQueryClient()
  const location = useLocation()
  const [step, setStep] = useState<Step>(1)
  const [selectedTemplate, setSelectedTemplate] = useState<any>(null)
  const [formData, setFormData] = useState<Record<string, string>>({})
  const [streaming, setStreaming] = useState('')
  const [generatedDocId, setGeneratedDocId] = useState<number | null>(null)
  const [docUnlocked, setDocUnlocked] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [isUnlocking, setIsUnlocking] = useState(false)
  const [unlockError, setUnlockError] = useState('')
  const [genError, setGenError] = useState('')
  const [category, setCategory] = useState('All')
  const [viewDoc, setViewDoc] = useState<any>(null)

  const { data: templates = [] } = useQuery({
    queryKey: ['templates'],
    queryFn: () => documentsAPI.getTemplates(),
    select: (d: any) => d || [],
  })

  const { data: documents = [] } = useQuery({
    queryKey: ['documents'],
    queryFn: () => documentsAPI.list(),
    select: (d: any) => d || [],
  })

  const filtered = category === 'All' ? templates : templates.filter((t: any) => getTemplateCategory(t.id) === category)

  // Handoff from Issue Navigator ("Draft this document →") — jump straight to Step 2
  // with the right template already chosen and the user's own description already
  // sitting in whichever field(s) are free-text narrative, instead of making them
  // describe the same situation twice. Only runs once templates have loaded, and
  // only acts on handoff state once (selectedTemplate guards against re-firing if
  // the user navigates back to this page later in the same session).
  useEffect(() => {
    const handoff = location.state as { templateId?: string; prefillFacts?: string } | null
    if (!handoff?.templateId || templates.length === 0 || selectedTemplate) return
    const match = templates.find((t: any) => t.id === handoff.templateId)
    if (!match) return
    setSelectedTemplate(match)
    if (handoff.prefillFacts) {
      const longFields = (match.fields ?? []).filter(isLongField)
      if (longFields.length > 0) {
        setFormData((prev) => {
          const next = { ...prev }
          for (const field of longFields) next[field] = handoff.prefillFacts!
          return next
        })
      }
    }
    setStep(2)
  }, [location.state, templates, selectedTemplate])

  async function handleGenerate() {
    if (!selectedTemplate) return
    setIsGenerating(true)
    setStreaming('')
    setDocUnlocked(false)
    setUnlockError('')
    setGenError('')
    setStep(3)

    // Generation is free — no payment check here. The preview streamed back is
    // genuinely truncated server-side; unlocking (below) is the paid step.
    const token = getAccessToken()
    try {
      const response = await fetch(getSSEUrl('/api/v1/documents/generate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ template_id: selectedTemplate.id, form_data: formData }),
      })
      if (!response.ok) {
        if (response.status === 402) window.dispatchEvent(new Event('lawgic:access-pending'))
        const body = await response.json().catch(() => ({}))
        setGenError(body?.detail?.message || 'Could not generate the document. Please try again.')
        return
      }

      await readEvents(response, (data) => {
        if (data.type === 'token') setStreaming((s) => s + data.content)
        if (data.type === 'done') setGeneratedDocId(data.document_id)
        if (data.type === 'error') setGenError(data.content || 'Could not generate the document. Please try again.')
      })
    } catch (err) {
      console.error(err)
      setGenError('Something went wrong while generating. Please try again.')
    } finally {
      setIsGenerating(false)
      // Only marked stale here: the API commits just after the stream ends, so refetching
      // now could miss the new document. handleReset, or reopening the page, refetches.
      qc.invalidateQueries({ queryKey: ['documents'], refetchType: 'none' })
    }
  }

  function handleReset() {
    qc.invalidateQueries({ queryKey: ['documents'] })
    setStep(1)
    setSelectedTemplate(null)
    setFormData({})
    setStreaming('')
    setGeneratedDocId(null)
    setDocUnlocked(false)
  }

  async function handleUnlockDoc() {
    if (!generatedDocId) return
    setIsUnlocking(true)
    setUnlockError('')
    try {
      const doc = await documentsAPI.unlock(generatedDocId)
      setStreaming(doc.content)
      setDocUnlocked(true)
      qc.invalidateQueries({ queryKey: ['documents'] })
    } catch (err: any) {
      if (err.response?.status === 402) {
        window.dispatchEvent(new Event('lawgic:access-pending'))
        return
      }
      setUnlockError(err.response?.data?.detail || 'Could not unlock. Please try again.')
    } finally {
      setIsUnlocking(false)
    }
  }

  async function downloadDoc() {
    await downloadPdf(streaming, selectedTemplate?.name || 'document')
  }

  function downloadTxt(content: string, title: string) {
    const blob = new Blob([content], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${title}.txt`
    a.click()
  }

  if (viewDoc) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => setViewDoc(null)} className="text-gray-500 hover:text-white transition-colors text-sm">← Back</button>
          <h1 className="font-serif text-xl font-bold text-white">{viewDoc.title}</h1>
        </div>
        <LawUpdateNotice kind="document" id={viewDoc.template_id} />
        {!viewDoc.unlocked && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 mb-4 flex items-center justify-between gap-4">
            <p className="text-gray-400 text-sm">This is a preview — unlock to see the rest and download it.</p>
            <button
              onClick={async () => {
                const doc = await documentsAPI.unlock(viewDoc.id).catch((err: any) => {
                  if (err.response?.status === 402) window.dispatchEvent(new Event('lawgic:access-pending'))
                  return null
                })
                if (doc) { setViewDoc(doc); qc.invalidateQueries({ queryKey: ['documents'] }) }
              }}
              className="bg-white text-black font-semibold px-4 py-2 rounded-lg text-xs hover:bg-gray-100 transition-colors flex-shrink-0"
            >
              Unlock (1 credit)
            </button>
          </div>
        )}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
          <pre className="text-gray-300 text-sm whitespace-pre-wrap leading-relaxed font-mono">{viewDoc.content}</pre>
        </div>
        {viewDoc.unlocked && (
          <div className="flex items-center gap-2 mt-4">
            <button
              onClick={() => downloadPdf(viewDoc.content, viewDoc.title)}
              className="text-xs bg-white text-black font-semibold hover:bg-gray-100 px-3 py-1.5 rounded-lg transition-colors"
            >
              Download PDF
            </button>
            <button
              onClick={() => downloadTxt(viewDoc.content, viewDoc.title)}
              className="text-xs bg-zinc-800 hover:bg-zinc-700 text-gray-300 px-3 py-1.5 rounded-lg transition-colors"
            >
              .txt
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="font-serif text-2xl font-bold text-white">Document Generator</h1>
          <p className="text-gray-500 text-sm mt-0.5">AI-drafted legal documents for Indian courts</p>
        </div>
        {step > 1 && (
          <button onClick={handleReset} className="text-gray-500 hover:text-white text-sm transition-colors">
            ← Start over
          </button>
        )}
      </div>

      {/* Step indicator */}
      <div className="flex items-center gap-4 mb-8">
        {[{ n: 1, label: 'Choose template' }, { n: 2, label: 'Fill details' }, { n: 3, label: 'Generated document' }].map(({ n, label }) => (
          <div key={n} className="flex items-center gap-2">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
              step === n ? 'bg-white text-black' :
              step > n ? 'bg-green-900 text-green-400' :
              'bg-zinc-800 text-gray-600'
            }`}>
              {step > n ? '✓' : n}
            </div>
            <span className={`text-sm hidden md:block ${step === n ? 'text-white' : 'text-gray-600'}`}>{label}</span>
            {n < 3 && <span className="text-gray-700 ml-2">→</span>}
          </div>
        ))}
      </div>

      {/* Step 1: Templates */}
      {step === 1 && (
        <div>
          <div className="flex gap-2 flex-wrap mb-5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`text-xs px-3 py-1.5 rounded-full transition-colors ${
                  category === cat ? 'bg-white text-black' : 'bg-zinc-900 border border-zinc-800 text-gray-400 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.map((t: any) => (
              <button
                key={t.id}
                onClick={() => { setSelectedTemplate(t); setStep(2) }}
                className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 text-left hover:border-zinc-600 transition-colors"
              >
                <div className="font-medium text-white text-sm mb-1">{t.name}</div>
                <div className="text-gray-500 text-xs leading-relaxed">{t.description}</div>
                {t.fields?.length > 0 && (
                  <div className="mt-2 text-xs text-gray-700">{t.fields.length} fields required</div>
                )}
              </button>
            ))}
          </div>

          {/* My documents */}
          {documents.length > 0 && (
            <div className="mt-10">
              <h2 className="text-sm font-medium text-gray-400 uppercase tracking-widest mb-4">My Documents</h2>
              <div className="space-y-2">
                {documents.map((d: any) => (
                  <div
                    key={d.id}
                    className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex items-center justify-between cursor-pointer hover:border-zinc-600 transition-colors"
                    onClick={() => setViewDoc(d)}
                  >
                    <div>
                      <div className="font-medium text-white text-sm">{d.title}</div>
                      <div className="text-gray-500 text-xs mt-0.5">{d.document_type} · {formatDate(d.created_at)}</div>
                    </div>
                    <div className="flex items-center gap-2 ml-3 flex-shrink-0">
                      {d.is_ai_generated && !d.unlocked && (
                        <span className="text-xs bg-yellow-950 text-yellow-400 px-2 py-0.5 rounded-full">🔒 Preview</span>
                      )}
                      {d.is_ai_generated && (
                        <span className="text-xs bg-zinc-800 text-gray-400 px-2 py-0.5 rounded-full">AI</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 2: Form */}
      {step === 2 && selectedTemplate && (
        <div className="max-w-2xl">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-5">
            <h2 className="font-medium text-white mb-1">{selectedTemplate.name}</h2>
            <p className="text-gray-500 text-sm">{selectedTemplate.description}</p>
          </div>

          <LawUpdateNotice kind="document" id={selectedTemplate.id} />

          {(location.state as any)?.prefillFacts && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 mb-4 text-xs text-gray-400">
              We've carried over what you described in Issue Navigator into the relevant field below —
              check it, then just fill in the names and dates only you know.
            </div>
          )}

          <div className="space-y-4 mb-6">
            {selectedTemplate.fields?.map((field: string) => {
              const label = field.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())
              const isLong = field.includes('fact') || field.includes('detail') || field.includes('ground') || field.includes('description')
              return (
                <div key={field}>
                  <label className="block text-sm text-gray-400 mb-1.5">{label}</label>
                  {isLong ? (
                    <textarea
                      value={formData[field] || ''}
                      onChange={(e) => setFormData({ ...formData, [field]: e.target.value })}
                      rows={3}
                      className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-4 py-2.5 text-white text-sm focus:outline-none focus:border-white transition-colors resize-none"
                      placeholder={`Enter ${label.toLowerCase()}...`}
                    />
                  ) : (
                    <input
                      value={formData[field] || ''}
                      onChange={(e) => setFormData({ ...formData, [field]: e.target.value })}
                      className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-4 py-2.5 text-white text-sm focus:outline-none focus:border-white transition-colors"
                      placeholder={`Enter ${label.toLowerCase()}...`}
                    />
                  )}
                </div>
              )
            })}
          </div>

          <button
            onClick={handleGenerate}
            className="w-full bg-white text-black font-semibold py-3 rounded-xl text-sm hover:bg-gray-100 transition-colors"
          >
            Generate Document with AI →
          </button>
        </div>
      )}

      {/* Step 3: Result */}
      {step === 3 && (
        <div>
          {isGenerating && !streaming && (
            <div className="text-center py-12 text-gray-500">
              <div className="text-4xl mb-4 animate-bounce">📄</div>
              <p>AI is drafting your document...</p>
            </div>
          )}

          {!isGenerating && genError && !streaming && (
            <div className="text-center py-12">
              <div className="bg-red-950 border border-red-800 text-red-300 rounded-xl px-4 py-3 text-sm mb-4 inline-block">{genError}</div>
              <div>
                <button onClick={() => setStep(2)} className="text-sm text-gray-400 hover:text-white transition-colors">
                  ← Back to form
                </button>
              </div>
            </div>
          )}

          {streaming && (
            <div>
              <LawUpdateNotice kind="document" id={selectedTemplate?.id} />
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  {isGenerating && <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />}
                  <span className="text-sm text-gray-400">
                    {isGenerating ? 'Generating...' : docUnlocked ? 'Document ready' : 'Preview ready'}
                  </span>
                </div>
                {!isGenerating && docUnlocked && (
                  <div className="flex items-center gap-2">
                    <button onClick={downloadDoc} className="text-xs bg-white text-black font-semibold hover:bg-gray-100 px-3 py-1.5 rounded-lg transition-colors">
                      Download PDF
                    </button>
                    <button onClick={() => downloadTxt(streaming, selectedTemplate?.name || 'document')} className="text-xs bg-zinc-800 hover:bg-zinc-700 text-gray-300 px-3 py-1.5 rounded-lg transition-colors">
                      .txt
                    </button>
                  </div>
                )}
              </div>
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 max-h-[60vh] overflow-y-auto">
                <pre className="text-gray-300 text-sm whitespace-pre-wrap leading-relaxed font-mono">
                  {streaming}
                  {isGenerating && <span className="animate-pulse">▋</span>}
                </pre>
              </div>

              {!isGenerating && !docUnlocked && (
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 mt-4 text-center">
                  <p className="text-gray-400 text-sm mb-3">That's a preview of the real draft — unlock to see the rest and download it.</p>
                  {unlockError && (
                    <div className="bg-red-950 border border-red-800 text-red-300 rounded-lg px-4 py-3 text-sm mb-3">{unlockError}</div>
                  )}
                  <button
                    onClick={handleUnlockDoc}
                    disabled={isUnlocking}
                    className="bg-white text-black font-semibold px-6 py-2.5 rounded-xl text-sm hover:bg-gray-100 transition-colors disabled:opacity-50"
                  >
                    {isUnlocking ? 'Unlocking...' : 'Unlock full document (1 credit)'}
                  </button>
                </div>
              )}

              {!isGenerating && (
                <div className="flex gap-3 mt-4">
                  <button onClick={handleReset} className="flex-1 bg-zinc-900 border border-zinc-800 text-white font-semibold py-3 rounded-xl text-sm hover:bg-zinc-800 transition-colors">
                    Generate Another
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
