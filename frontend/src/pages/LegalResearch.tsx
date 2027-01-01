import { Search, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { errorMessage, researchAPI } from '../lib/api'

const CATEGORIES = [
  { id: 'statute', label: 'Statutes & Acts' },
  { id: 'case', label: 'Case Law' },
  { id: 'principle', label: 'Legal Principles' },
]

const QUICK_SEARCHES = [
  'Section 103 BNS murder', 'Section 138 NI Act cheque bounce', 'Article 21 right to life',
  'Section 85 BNS cruelty by husband', 'RERA builder delay compensation', 'Consumer Protection Act 2019',
  'RTI Act exemptions', 'Section 64 BNS rape punishment', 'Maneka Gandhi judgment', 'Shreya Singhal case',
]

interface SearchResult {
  title: string
  content: string
  category: string
  keywords?: string[]
  source?: string
}

export default function LegalResearch() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | undefined>(undefined)
  const [results, setResults] = useState<SearchResult[]>([])
  const [aiSummary, setAiSummary] = useState('')
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null)

  const searchMutation = useMutation({
    mutationFn: (q: string) => researchAPI.search({ query: q, category }),
    onSuccess: (data: any) => {
      setResults(data.results || [])
      setAiSummary(data.ai_summary || '')
    },
  })

  function handleSearch(q?: string) {
    const searchQ = q || query
    if (!searchQ.trim()) return
    if (q) setQuery(q)
    searchMutation.mutate(searchQ)
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="font-serif text-2xl font-bold text-white">Legal Research</h1>
        <p className="text-gray-400 text-sm mt-0.5">Search Indian statutes, case law, and legal principles with AI</p>
      </div>

      {/* Search bar */}
      <div className="frame p-5 mb-5">
        <div className="flex gap-3 mb-4">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="Search statutes, sections, judgments, legal principles..."
            className="field min-w-0 flex-1 px-4 py-2.5"
          />
          <button
            onClick={() => handleSearch()}
            disabled={!query.trim() || searchMutation.isPending}
            className="cut-btn text-black font-semibold px-6 py-2.5 text-sm disabled:opacity-50"
          >
            {searchMutation.isPending ? 'Searching...' : 'Search'}
          </button>
        </div>
        {searchMutation.isError && (
          <p role="alert" className="text-red-300 text-sm mb-4">{errorMessage(searchMutation.error, 'Search failed. Please try again.')}</p>
        )}

        <div className="flex flex-wrap gap-2">
          <span className="text-xs text-gray-400">Filter:</span>
          <button
            onClick={() => setCategory(undefined)}
            className={`text-xs px-2.5 py-1 rounded-sm transition-colors ${!category ? 'bg-white text-black' : 'bg-zinc-800 text-gray-400 hover:text-white'}`}
          >
            All
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setCategory(cat.id === category ? undefined : cat.id)}
              className={`text-xs px-2.5 py-1 rounded-sm transition-colors ${category === cat.id ? 'bg-white text-black' : 'bg-zinc-800 text-gray-400 hover:text-white'}`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      <p className="text-sm text-gray-400 mb-6">
        Only need the new number for an old IPC or CrPC section?{' '}
        <Link to="/sections" className="text-white underline underline-offset-4">Look it up free</Link>
      </p>

      {/* Quick searches */}
      {results.length === 0 && !searchMutation.isPending && (
        <div className="mb-8">
          <p className="text-xs text-gray-400 mb-3">Quick searches:</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_SEARCHES.map((s) => (
              <button
                key={s}
                onClick={() => handleSearch(s)}
                className="text-xs bg-zinc-900 border border-zinc-800 text-gray-400 px-3 py-1.5 rounded-sm hover:border-zinc-600 hover:text-white transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {searchMutation.isPending && (
        <div className="text-center py-12 text-gray-400">
          <Search className="h-9 w-9 text-gold mx-auto mb-4 animate-pulse" aria-hidden="true" />
          <p>Searching Indian legal database...</p>
        </div>
      )}

      {/* AI Summary */}
      {aiSummary && (
        <div className="frame p-5 mb-5">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="h-4 w-4 text-gold" aria-hidden="true" />
            <span className="text-sm font-medium text-white">AI Legal Summary</span>
          </div>
          <p className="text-gray-400 text-sm leading-relaxed whitespace-pre-wrap">{aiSummary}</p>
        </div>
      )}

      {/* Results */}
      {results.length > 0 && (
        <div>
          <p className="text-xs text-gray-400 mb-3">{results.length} results for "{query}"</p>
          <div className="space-y-3">
            {results.map((result, i) => (
              <div key={i} className="frame frame-hover">
                <div
                  className="p-5 cursor-pointer"
                  onClick={() => setExpandedIdx(expandedIdx === i ? null : i)}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs bg-zinc-800 text-gray-400 px-2 py-0.5 rounded-sm capitalize">
                          {result.category}
                        </span>
                        {result.source && (
                          <span className="text-xs text-gray-400">{result.source}</span>
                        )}
                      </div>
                      <h3 className="font-sans font-semibold text-white">{result.title}</h3>
                      <p className="text-gray-400 text-sm mt-1 line-clamp-2">{result.content}</p>
                    </div>
                    <span className="text-gray-400 ml-4 flex-shrink-0">{expandedIdx === i ? '▲' : '▼'}</span>
                  </div>
                </div>

                {expandedIdx === i && (
                  <div className="px-5 pb-5 border-t border-zinc-800 pt-4">
                    <p className="text-gray-300 text-sm leading-relaxed whitespace-pre-wrap">{result.content}</p>
                    {(result.keywords?.length ?? 0) > 0 && (
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {result.keywords?.map((kw) => (
                          <button
                            key={kw}
                            onClick={() => handleSearch(kw)}
                            className="text-xs bg-zinc-800 hover:bg-zinc-700 text-gray-400 px-2.5 py-1 rounded-sm transition-colors"
                          >
                            {kw}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {searchMutation.isSuccess && results.length === 0 && (
        <div className="frame text-center py-12 text-gray-400">
          <p>No results found. Try different keywords.</p>
        </div>
      )}
    </div>
  )
}
