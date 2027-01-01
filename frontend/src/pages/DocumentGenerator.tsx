import { FileText, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { documentsAPI, getSSEUrl, getAccessToken } from '../lib/api'
import { readEvents } from '../lib/sse'
import { formatDate } from '../lib/utils'
import LawUpdateNotice from '../components/LawUpdateNotice'
import { clearDraft, readDraft } from '../lib/draftHandoff'
import { CHEQUE_FIELDS } from '../data/chequeFields'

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
  if (['bail_application', 'anticipatory_bail', 'fir_complaint', 'vakalatnama', 'cheque_bounce_complaint'].includes(id)) return 'Criminal'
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

  // The same handoff from the public cheque bounce page, where the visitor may have had
  // to sign in on the way here.
  useEffect(() => {
    const draft = readDraft()
    if (!draft || templates.length === 0) return
    clearDraft()
    const match = templates.find((t: any) => t.id === draft.templateId)
    if (!match) return
    setSelectedTemplate(match)
    setFormData(draft.form)
    setStep(2)
  }, [templates])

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
          <button onClick={() => setViewDoc(null)} className="text-gray-400 hover:text-white transition-colors text-sm">← Back</button>
          <h1 className="font-serif text-xl font-bold text-white">{viewDoc.title}</h1>
        </div>
        <LawUpdateNotice templateId={viewDoc.template_id} createdAt={viewDoc.created_at} />
        {!viewDoc.unlocked && (
          <div className="frame p-5 mb-4 flex items-center justify-between gap-4">
            <p className="text-gray-400 text-sm">This is a preview — unlock to see the rest and download it.</p>
            <button
              onClick={async () => {
                const doc = await documentsAPI.unlock(viewDoc.id).catch((err: any) => {
                  if (err.response?.status === 402) window.dispatchEvent(new Event('lawgic:access-pending'))
                  return null
                })
                if (doc) { setViewDoc(doc); qc.invalidateQueries({ queryKey: ['documents'] }) }
              }}
              className="cut-btn cut-btn-sm text-black font-semibold px-4 py-2 text-xs flex-shrink-0"
            >
              Unlock (1 credit)
            </button>
          </div>
        )}
        <div className="frame p-6">
          <pre className="text-gray-300 text-sm whitespace-pre-wrap leading-relaxed font-mono">{viewDoc.content}</pre>
        </div>
        {viewDoc.unlocked && (
          <div className="flex items-center gap-2 mt-4">
            <button
              onClick={() => downloadPdf(viewDoc.content, viewDoc.title)}
              className="cut-btn cut-btn-sm text-xs text-black font-semibold px-3 py-1.5"
            >
              Download PDF
            </button>
            <button
              onClick={() => downloadTxt(viewDoc.content, viewDoc.title)}
              className="cut-btn cut-btn-dark cut-btn-sm text-xs text-gray-300 px-3 py-1.5"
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
          <p className="text-gray-400 text-sm mt-0.5">Draft legal documents for Indian courts</p>
        </div>
        {step > 1 && (
          <button onClick={handleReset} className="text-gray-400 hover:text-white text-sm transition-colors">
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
              'bg-zinc-800 text-gray-400'
            }`}>
              {step > n ? '✓' : n}
            </div>
            <span className={`text-sm hidden md:block ${step === n ? 'text-white' : 'text-gray-400'}`}>{label}</span>
            {n < 3 && <span className="text-gray-400 ml-2">→</span>}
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
                className={`text-xs px-3 py-1.5 rounded-sm transition-colors ${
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
                className="frame frame-sm frame-hover p-4 text-left"
              >
                <div className="font-medium text-white text-sm mb-1">{t.name}</div>
                <div className="text-gray-400 text-xs leading-relaxed">{t.description}</div>
                {t.fields?.length > 0 && (
                  <div className="mt-2 text-xs text-gray-400">{t.fields.length} fields required</div>
                )}
              </button>
            ))}
          </div>

          {/* My documents */}
          {documents.length > 0 && (
            <div className="mt-10">
              <h2 className="mb-4 font-sans font-semibold text-white">My Documents</h2>
              <div className="space-y-2">
                {documents.map((d: any) => (
                  <div
                    key={d.id}
                    className="frame frame-sm frame-hover p-4 flex items-center justify-between cursor-pointer"
                    onClick={() => setViewDoc(d)}
                  >
                    <div>
                      <div className="font-medium text-white text-sm">{d.title}</div>
                      <div className="text-gray-400 text-xs mt-0.5">{d.document_type} · {formatDate(d.created_at)}</div>
                    </div>
                    <div className="flex items-center gap-2 ml-3 flex-shrink-0">
                      {!d.unlocked && (
                        <span className="inline-flex items-center gap-1 text-xs bg-yellow-950 text-yellow-400 px-2 py-0.5 rounded-sm"><Lock className="h-3 w-3" aria-hidden="true" /> Preview</span>
                      )}
                      {d.is_ai_generated && (
                        <span className="text-xs bg-zinc-800 text-gray-400 px-2 py-0.5 rounded-sm">AI</span>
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
          <div className="frame p-6 mb-5">
            <h2 className="font-sans font-semibold text-white mb-1">{selectedTemplate.name}</h2>
            <p className="text-gray-400 text-sm">{selectedTemplate.description}</p>
          </div>


          {(location.state as any)?.prefillFacts && (
            <div className="frame frame-sm px-4 py-2.5 mb-4 text-xs text-gray-400">
              We've carried over what you described in Issue Navigator into the relevant field below —
              check it, then just fill in the names and dates only you know.
            </div>
          )}

          <div className="space-y-4 mb-6">
            {selectedTemplate.fields?.map((field: string) => {
              const info = selectedTemplate.fixed ? CHEQUE_FIELDS[field] : undefined
              const label = info?.label ?? field.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())
              const isDate = field === 'incident_date' || (selectedTemplate.fixed && field.endsWith('_date'))
              return (
                <div key={field}>
                  <label htmlFor={`field-${field}`} className="block text-sm text-gray-400 mb-1.5">{label}</label>
                  {info?.options ? (
                    <select
                      id={`field-${field}`}
                      value={formData[field] || info.options[0]}
                      onChange={(e) => setFormData({ ...formData, [field]: e.target.value })}
                      className="field px-4 py-2.5 [color-scheme:dark]"
                    >
                      {info.options.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  ) : isLongField(field) ? (
                    <textarea
                      id={`field-${field}`}
                      value={formData[field] || ''}
                      onChange={(e) => setFormData({ ...formData, [field]: e.target.value })}
                      rows={3}
                      className="field px-4 py-2.5 resize-none"
                      placeholder={`Enter ${label.toLowerCase()}...`}
                    />
                  ) : (
                    <input
                      id={`field-${field}`}
                      type={isDate ? 'date' : 'text'}
                      value={formData[field] || ''}
                      onChange={(e) => setFormData({ ...formData, [field]: e.target.value })}
                      className="field px-4 py-2.5 [color-scheme:dark]"
                      placeholder={`Enter ${label.toLowerCase()}...`}
                    />
                  )}
                  {info?.help && <p className="text-xs text-gray-400 mt-1.5">{info.help}</p>}
                  {field === 'incident_date' && (
                    <p className="text-xs text-gray-400 mt-1.5">This decides which law applies: the IPC before 1 July 2024, the BNS from that date.</p>
                  )}
                </div>
              )
            })}
          </div>

          <button
            onClick={handleGenerate}
            className="cut-btn w-full text-black font-semibold py-3 text-sm"
          >
            {selectedTemplate.fixed ? 'Create draft' : 'Generate Document with AI →'}
          </button>
        </div>
      )}

      {/* Step 3: Result */}
      {step === 3 && (
        <div>
          {isGenerating && !streaming && (
            <div className="text-center py-12 text-gray-400">
              <FileText className="h-9 w-9 text-gold mx-auto mb-4 animate-pulse" aria-hidden="true" />
              <p>{selectedTemplate?.fixed ? 'Filling in your draft...' : 'AI is drafting your document...'}</p>
            </div>
          )}

          {!isGenerating && genError && !streaming && (
            <div className="text-center py-12">
              <div className="bg-red-950 border border-red-800 text-red-300 px-4 py-3 text-sm mb-4 inline-block rounded-sm">{genError}</div>
              <div>
                <button onClick={() => setStep(2)} className="text-sm text-gray-400 hover:text-white transition-colors">
                  ← Back to form
                </button>
              </div>
            </div>
          )}

          {streaming && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  {isGenerating && <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />}
                  <span className="text-sm text-gray-400">
                    {isGenerating ? 'Generating...' : docUnlocked ? 'Document ready' : 'Preview ready'}
                  </span>
                </div>
                {!isGenerating && docUnlocked && (
                  <div className="flex items-center gap-2">
                    <button onClick={downloadDoc} className="cut-btn cut-btn-sm text-xs text-black font-semibold px-3 py-1.5">
                      Download PDF
                    </button>
                    <button onClick={() => downloadTxt(streaming, selectedTemplate?.name || 'document')} className="cut-btn cut-btn-dark cut-btn-sm text-xs text-gray-300 px-3 py-1.5">
                      .txt
                    </button>
                  </div>
                )}
              </div>
              <div className="frame p-1.5">
                <pre tabIndex={0} aria-label="Document text" className="p-5 max-h-[60vh] overflow-y-auto text-gray-300 text-sm whitespace-pre-wrap leading-relaxed font-mono">
                  {streaming}
                  {isGenerating && <span className="animate-pulse">▋</span>}
                </pre>
              </div>

              {!isGenerating && !docUnlocked && (
                <div className="frame p-5 mt-4 text-center">
                  <p className="text-gray-400 text-sm mb-3">That's a preview of the real draft — unlock to see the rest and download it.</p>
                  {unlockError && (
                    <div className="bg-red-950 border border-red-800 text-red-300 px-4 py-3 text-sm mb-3 rounded-sm">{unlockError}</div>
                  )}
                  <button
                    onClick={handleUnlockDoc}
                    disabled={isUnlocking}
                    className="cut-btn text-black font-semibold px-6 py-2.5 text-sm disabled:opacity-50"
                  >
                    {isUnlocking ? 'Unlocking...' : 'Unlock full document (1 credit)'}
                  </button>
                </div>
              )}

              {!isGenerating && (
                <div className="flex gap-3 mt-4">
                  <button onClick={handleReset} className="frame frame-sm frame-hover flex-1 text-white font-semibold py-3 text-sm">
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
