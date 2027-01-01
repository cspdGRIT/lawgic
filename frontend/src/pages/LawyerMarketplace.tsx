import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { errorMessage, lawyersAPI } from '../lib/api'
import { formatINR } from '../lib/utils'

const CITIES = ['All', 'Delhi', 'Mumbai', 'Bangalore', 'Chennai', 'Hyderabad', 'Kolkata', 'Ahmedabad', 'Pune']
const PRACTICE_AREAS = ['All', 'Criminal Law', 'Family Law', 'Property Law', 'Consumer Law', 'Corporate Law', 'Labour Law', 'Tax Law', 'IP Law', 'Constitutional Law']

function StarRating({ rating }: { rating: number }) {
  return (
    <span className="text-yellow-500 text-xs">
      {'★'.repeat(Math.floor(rating))}{'☆'.repeat(5 - Math.floor(rating))}
      <span className="text-gray-400 ml-1">{rating.toFixed(1)}</span>
    </span>
  )
}

function LawyerCard({ lawyer, onSelect }: { lawyer: any; onSelect: () => void }) {
  return (
    <div className="frame frame-hover p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="font-medium text-white">{lawyer.full_name}</div>
          <div className="text-gray-400 text-xs mt-0.5">{lawyer.city}, {lawyer.state}</div>
        </div>
        <div className="flex flex-col items-end gap-1">
          {lawyer.verified && (
            <span className="text-xs bg-green-950 text-green-400 px-2 py-0.5 rounded-sm">Verified ✓</span>
          )}
          <StarRating rating={lawyer.rating} />
          <span className="text-gray-400 text-xs">({lawyer.review_count} reviews)</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        {lawyer.specializations?.slice(0, 3).map((s: string) => (
          <span key={s} className="text-xs bg-zinc-800 text-gray-400 px-2 py-0.5 rounded-sm">{s}</span>
        ))}
      </div>

      <p className="text-gray-400 text-xs leading-relaxed mb-4 line-clamp-2">{lawyer.bio}</p>

      <div className="flex flex-wrap gap-1.5 mb-4">
        {lawyer.languages?.slice(0, 4).map((lang: string) => (
          <span key={lang} className="text-xs text-gray-400">{lang}</span>
        ))}
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-zinc-800">
        <div>
          <div className="text-white text-sm font-medium">{formatINR(lawyer.consultation_fee)}</div>
          <div className="text-gray-400 text-xs">consultation</div>
        </div>
        <div className="text-right">
          <div className="text-gray-400 text-sm">{formatINR(lawyer.hourly_rate)}/hr</div>
          <div className="text-gray-400 text-xs">{lawyer.years_experience} yrs exp</div>
        </div>
        <button
          onClick={onSelect}
          className="cut-btn cut-btn-sm text-black text-xs font-semibold px-4 py-2"
        >
          View profile
        </button>
      </div>

      {lawyer.match_score && (
        <div className="mt-3 pt-3 border-t border-zinc-800">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">AI Match Score</span>
            <span className="text-xs text-green-400 font-medium">{Math.round(lawyer.match_score * 100)}%</span>
          </div>
          {lawyer.match_reason && (
            <p className="text-xs text-gray-400 mt-1 italic">{lawyer.match_reason}</p>
          )}
        </div>
      )}
    </div>
  )
}

export default function LawyerMarketplace() {
  const [city, setCity] = useState('All')
  const [practiceArea, setPracticeArea] = useState('All')
  const [matchQuery, setMatchQuery] = useState('')
  const [matchResults, setMatchResults] = useState<any[]>([])
  const [selectedLawyer, setSelectedLawyer] = useState<any>(null)

  const { data: lawyers = [], isLoading, isError } = useQuery({
    queryKey: ['lawyers', city, practiceArea],
    queryFn: () => lawyersAPI.list({
      city: city !== 'All' ? city : undefined,
      practice_area: practiceArea !== 'All' ? practiceArea : undefined,
    }),
    select: (d: any) => d || [],
  })

  const matchMutation = useMutation({
    mutationFn: (query: string) => lawyersAPI.match({ case_description: query }),
    onSuccess: (data: any) => setMatchResults(data.matches || []),
  })
  const noFilters = city === 'All' && practiceArea === 'All'

  const displayLawyers = matchResults.length > 0 ? matchResults : lawyers

  if (selectedLawyer) {
    return (
      <div className="max-w-2xl mx-auto">
        <button onClick={() => setSelectedLawyer(null)} className="text-gray-400 hover:text-white text-sm mb-6 transition-colors">
          ← Back to search
        </button>
        <div className="frame p-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="font-serif text-2xl font-bold text-white">{selectedLawyer.full_name}</h2>
              <div className="text-gray-400 text-sm mt-1">{selectedLawyer.city}, {selectedLawyer.state}</div>
              <div className="mt-1"><StarRating rating={selectedLawyer.rating} /></div>
            </div>
            {selectedLawyer.verified && (
              <span className="text-xs bg-green-950 text-green-400 px-3 py-1 rounded-sm">Verified</span>
            )}
          </div>

          <p className="text-gray-400 text-sm leading-relaxed mb-5">{selectedLawyer.bio}</p>

          <div className="grid grid-cols-2 gap-4 mb-5">
            <div className="p-4 bg-zinc-900 border border-zinc-800 rounded-sm">
              <div className="text-xs text-gray-400 mb-1">Bar Council Number</div>
              <div className="text-white text-sm font-mono">{selectedLawyer.bar_council_number}</div>
            </div>
            <div className="p-4 bg-zinc-900 border border-zinc-800 rounded-sm">
              <div className="text-xs text-gray-400 mb-1">Experience</div>
              <div className="text-white text-sm">{selectedLawyer.years_experience} years</div>
            </div>
            <div className="p-4 bg-zinc-900 border border-zinc-800 rounded-sm">
              <div className="text-xs text-gray-400 mb-1">Consultation Fee</div>
              <div className="text-white text-sm">{formatINR(selectedLawyer.consultation_fee)}</div>
            </div>
            <div className="p-4 bg-zinc-900 border border-zinc-800 rounded-sm">
              <div className="text-xs text-gray-400 mb-1">Hourly Rate</div>
              <div className="text-white text-sm">{formatINR(selectedLawyer.hourly_rate)}/hr</div>
            </div>
          </div>

          <div className="mb-5">
            <div className="text-xs text-gray-400 mb-2">Practice Areas</div>
            <div className="flex flex-wrap gap-2">
              {selectedLawyer.practice_areas?.map((a: string) => (
                <span key={a} className="text-xs bg-zinc-800 text-gray-300 px-2.5 py-1 rounded-sm">{a}</span>
              ))}
            </div>
          </div>

          <div className="mb-5">
            <div className="text-xs text-gray-400 mb-2">Courts</div>
            <div className="flex flex-wrap gap-2">
              {selectedLawyer.court_levels?.map((c: string) => (
                <span key={c} className="text-xs bg-zinc-800 text-gray-400 px-2.5 py-1 rounded-sm">{c}</span>
              ))}
            </div>
          </div>

          <div className="mb-6">
            <div className="text-xs text-gray-400 mb-2">Languages</div>
            <div className="flex flex-wrap gap-2">
              {selectedLawyer.languages?.map((l: string) => (
                <span key={l} className="text-xs text-gray-400">{l}</span>
              ))}
            </div>
          </div>

          <div className="p-4 text-center bg-zinc-900 border border-zinc-800 rounded-sm">
            <p className="text-gray-400 text-sm">
              Booking through Lawgic isn't available yet. Before you hire anyone, check their enrolment number with the State Bar Council.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (noFilters && !isLoading && !isError && lawyers.length === 0) {
    return (
      <div className="frame max-w-2xl mx-auto text-center p-8">
        <h1 className="font-serif text-2xl font-bold text-white mb-3">No advocates listed yet</h1>
        <p className="text-gray-400 text-sm leading-relaxed mb-6">
          We only list advocates whose enrolment we've checked, and none are listed so far. You may qualify for a
          free lawyer through government legal aid. The NALSA helpline is{' '}
          <a href="tel:15100" className="text-white underline">15100</a>.
        </p>
        <Link
          to="/legal-aid-check"
          className="cut-btn inline-block text-black font-semibold px-6 py-2.5 text-sm"
        >
          Check if you qualify
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="font-serif text-2xl font-bold text-white">Lawyer Marketplace</h1>
        <p className="text-gray-400 text-sm mt-0.5">Advocates matched to your case</p>
      </div>

      {/* AI Match */}
      <div className="frame p-5 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="h-4 w-4 text-gold" aria-hidden="true" />
          <span className="font-medium text-white text-sm">AI Lawyer Matching</span>
        </div>
        <div className="flex gap-3">
          <input
            value={matchQuery}
            onChange={(e) => setMatchQuery(e.target.value)}
            placeholder="Describe your legal situation (e.g., 'cheque bounce case in Mumbai, budget ₹5000/hr')"
            className="field min-w-0 flex-1 px-4 py-2.5"
            onKeyDown={(e) => e.key === 'Enter' && matchMutation.mutate(matchQuery)}
          />
          <button
            onClick={() => matchMutation.mutate(matchQuery)}
            disabled={!matchQuery.trim() || matchMutation.isPending}
            className="cut-btn text-black font-semibold px-5 py-2.5 text-sm disabled:opacity-50"
          >
            {matchMutation.isPending ? 'Matching...' : 'Find Match'}
          </button>
          {matchResults.length > 0 && (
            <button onClick={() => setMatchResults([])} className="text-gray-400 hover:text-white text-sm transition-colors px-2">
              Clear
            </button>
          )}
        </div>
        {matchMutation.isError && (
          <p role="alert" className="text-red-300 text-sm mt-3">{errorMessage(matchMutation.error, 'Could not find a match. Please try again.')}</p>
        )}
        {matchMutation.isSuccess && matchResults.length === 0 && matchMutation.data?.matches?.length === 0 && (
          <p className="text-gray-400 text-sm mt-3">{matchMutation.data.summary}</p>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-4 mb-6">
        <div>
          <label className="text-xs text-gray-400 block mb-1.5">City</label>
          <div className="flex flex-wrap gap-1.5">
            {CITIES.map((c) => (
              <button
                key={c}
                onClick={() => { setCity(c); setMatchResults([]) }}
                className={`text-xs px-3 py-1.5 rounded-sm transition-colors ${
                  city === c ? 'bg-white text-black' : 'bg-zinc-900 border border-zinc-800 text-gray-400 hover:text-white'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Practice area filter */}
      <div className="flex gap-2 flex-wrap mb-6">
        {PRACTICE_AREAS.map((p) => (
          <button
            key={p}
            onClick={() => { setPracticeArea(p); setMatchResults([]) }}
            className={`text-xs px-3 py-1.5 rounded-sm transition-colors ${
              practiceArea === p ? 'bg-white text-black' : 'bg-zinc-900 border border-zinc-800 text-gray-400 hover:text-white'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {matchResults.length > 0 && (
        <div className="flex items-center gap-2 mb-4 text-sm text-gray-400">
          <span className="text-green-500">✓</span>
          Showing {matchResults.length} AI-matched lawyers for your case
        </div>
      )}

      {isLoading ? (
        <div className="text-center py-12 text-gray-400">Loading lawyers...</div>
      ) : isError ? (
        <div role="alert" className="frame text-center py-12 text-red-300">
          Could not load lawyers. Please refresh the page.
        </div>
      ) : displayLawyers.length === 0 ? (
        <div className="frame text-center py-12 text-gray-400">
          No lawyers found for the selected filters.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {displayLawyers.map((lawyer: any) => (
            <LawyerCard key={lawyer.id} lawyer={lawyer} onSelect={() => setSelectedLawyer(lawyer)} />
          ))}
        </div>
      )}
    </div>
  )
}
