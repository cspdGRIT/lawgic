import { lazy, Suspense, type ComponentType } from 'react'
import { Link } from 'react-router-dom'
import {
  BookOpenCheck, Check, Compass, CreditCard, FileText, HeartHandshake, Languages, LogOut, Scale, Search, UserCheck, Users,
} from 'lucide-react'
import AgentFlow from '../components/AgentFlow'
import { useAuthStore } from '../store'
import supremeCourt from '../assets/supreme-court-of-india.jpg'
import telanganaHighCourt from '../assets/telangana-high-court.jpg'
import memberPhoto from '../assets/member-photo.jpg'

// The graphs bring D3 with them, so they load after the page. If one can't load, the page
// still works without it.
const optional = <P extends object>(load: () => Promise<{ default: ComponentType<P> }>) =>
  lazy(() => load().catch(() => ({ default: (() => null) as ComponentType<P> })))
const Rosette = optional(() => import('../components/graphs/Rosette'))
const CourtCases = optional(() => import('../components/graphs/CourtCases'))
const LegalMap = optional(() => import('../components/graphs/LegalMap'))

const FEATURES = [
  { icon: Compass, title: 'Describe your issue', desc: 'Say what happened in your own words, in any language. Learn which forum to approach, what to file and what it may cost.' },
  { icon: Scale, title: 'Case analysis', desc: 'Turn your case facts into strengths, risks, strategy and next steps.' },
  { icon: FileText, title: '30 legal templates', desc: 'From Vakalatnama to PIL, drafted from your details and ready to review before filing.' },
  { icon: Search, title: 'Legal research', desc: 'Search Indian laws and judgments, with summaries in plain language.' },
  { icon: Languages, title: '22 Indian languages', desc: 'Ask questions and translate legal text in every scheduled Indian language.' },
  { icon: HeartHandshake, title: 'Free legal aid check', desc: 'See in two minutes whether you may qualify for a government-funded lawyer.' },
  { icon: BookOpenCheck, title: 'Know your rights', desc: 'Free guides on arrest, work, tenancy and more. No account needed.' },
  { icon: Users, title: 'Lawyer matching', desc: "Advocates whose enrolment we've checked.", soon: true },
]

// CC BY-SA 4.0: the credit, source and licence links must stay with the photos.
const COURTS = [
  {
    name: 'Supreme Court of India', place: 'New Delhi', photo: supremeCourt, width: 960, height: 597, by: 'Subhashish Panigrahi',
    source: 'https://commons.wikimedia.org/wiki/File:Supreme_Court_of_India_01.jpg',
  },
  {
    name: 'Telangana High Court', place: 'Hyderabad', photo: telanganaHighCourt, width: 960, height: 639, by: 'iMahesh',
    source: 'https://commons.wikimedia.org/wiki/File:High_Court_of_Telangana_in_Hyderabad.jpg',
  },
]

const PROMISES = [
  { icon: UserCheck, title: 'You stay in charge', desc: 'Lawgic gives you information and drafts. You, or your advocate, decide what to do with them.' },
  { icon: CreditCard, title: 'Pay only for answers', desc: "If the AI can't answer, you aren't charged." },
  { icon: LogOut, title: 'Leave in one tap', desc: 'Quick Exit is on every page, for anyone who needs to close Lawgic in a hurry.' },
]

// Public page: no enrolment or membership numbers, contact details, or links to pages that show them.
// Never add the real values for the hidden rows: this repository is public.
// What may be shown of the association's record. "•" stands for a hidden part: the real
// values are left out of the code too, because the repository and page source are public.
const MEMBER_RECORD = [
  { label: 'Membership ID', value: 'THCAA•••••••••' },
  { label: 'Full name', value: '••••••••••••' },
  { label: 'Mobile', value: '••••••••••' },
  { label: 'Email ID', value: '••••••••••••' },
  { label: 'Enrolment number', value: 'TS/•••/2026' },
  { label: 'Address', value: '••••••••, Hyderabad' },
]

const DOMAINS = [
  'Criminal law', 'Civil procedure', 'Consumer protection', 'Property and RERA', 'Family and matrimonial', 'Labour law',
  'Cheque bounce', 'Right to Information', 'Workplace harassment', 'Cyber law', 'GST and tax', 'Insolvency', 'Constitutional law',
]

// Mirrors backend/app/api/v1/payments.py PLANS_META exactly — this used to show
// different prices/limits than the real checkout on /pricing, which is the kind of
// mismatch that breaks trust the moment someone compares the two.
const PRICING = [
  {
    name: 'Free',
    price: '₹0',
    period: 'forever',
    features: ['3 AI queries/month', '3 cases', '5 document drafts', '5 legal research searches', 'Community support'],
    cta: 'Get started',
    highlight: false,
  },
  {
    name: 'Pro',
    price: '₹499',
    period: 'per month',
    features: ['500 AI queries/month', '50 cases', '100 document drafts', '100 legal research searches', 'Priority support', 'Indian Kanoon case search'],
    cta: 'Choose Pro',
    highlight: true,
  },
  {
    name: 'Firm',
    price: '₹1,999',
    period: 'per month',
    features: ['Unlimited AI queries', 'Unlimited cases', 'Unlimited documents', 'Unlimited research', 'Dedicated support'],
    cta: 'Choose Firm',
    highlight: false,
  },
]

export default function Landing() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Nav */}
      <nav className="fixed top-[var(--banner-h)] left-0 right-0 z-50 border-b border-zinc-900 bg-black/80 backdrop-blur-sm">
        {/* pr-28 keeps the buttons clear of the fixed Quick Exit button */}
        <div className="max-w-7xl mx-auto pl-4 sm:pl-6 pr-28 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-serif text-2xl font-bold">Lawgic</span>
            <span className="hidden sm:inline text-[10px] bg-zinc-800 text-gray-400 px-1.5 py-0.5 rounded uppercase tracking-widest">.AI</span>
          </div>
          <div className="flex items-center gap-4">
            {isAuthenticated ? (
              <Link to="/dashboard" className="cut-btn [--cut:7px] text-black text-sm font-semibold px-3 sm:px-4 py-2">
                <span className="hidden sm:inline">Go to </span>Dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className="hidden sm:inline text-gray-400 text-sm hover:text-white transition-colors">Sign in</Link>
                <Link to="/register" className="cut-btn [--cut:7px] text-black text-sm font-semibold px-4 py-2">
                  <span className="sm:hidden">Sign up</span>
                  <span className="hidden sm:inline">Get started free</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>

      <main>
      {/* Hero */}
      <section className="relative pt-28 pb-20 px-4 sm:px-6 overflow-hidden">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[640px] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(201,168,76,0.16),transparent)]" />
        <Suspense fallback={null}>
          <Rosette className="absolute left-1/2 top-[-60px] w-[900px] max-w-none -translate-x-1/2 opacity-30 [mask-image:radial-gradient(closest-side,transparent_38%,#000_75%)]" />
        </Suspense>
        <div className="relative max-w-4xl mx-auto text-center">
          <h1 className="font-serif text-5xl sm:text-6xl md:text-7xl font-bold leading-[1.05] mb-4">
            The Legal <span className="text-gold">AI</span>d
          </h1>
          <figure className="mb-6">
            <blockquote lang="sa" className="font-devanagari text-2xl sm:text-3xl text-gold leading-normal">यतो धर्मस्ततो जयः</blockquote>
            <figcaption className="text-gray-400 text-sm mt-1">“Where there is dharma, there is victory.” Motto of the Supreme Court of India</figcaption>
          </figure>
          <p className="text-xl md:text-2xl text-white font-medium mb-3">Agentic AI legal platform by IITians</p>
          <p className="text-gray-400 text-base md:text-lg max-w-2xl mx-auto mb-7 leading-relaxed">
            Tell us what happened. A team of AI agents works out what you need, researches and drafts for you, and shows you what to do next.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/register" className="cut-btn text-black font-semibold px-8 py-3.5 text-sm">
              Start for free
            </Link>
            <Link to="/login" className="frame frame-sm [--cut:10px] [--frame-cut:10px] text-white font-semibold px-8 py-3.5 text-sm">
              Sign in
            </Link>
            <Link to="/login?mode=explore" className="text-gray-300 font-semibold px-8 py-3.5 rounded-sm hover:text-white hover:bg-zinc-900 transition-colors text-sm">
              Just explore
            </Link>
          </div>
          <p className="text-gray-400 text-sm mt-4">No credit card needed</p>
        </div>
        <div className="relative max-w-6xl mx-auto mt-10">
          <AgentFlow />
        </div>
      </section>

      {/* Courts */}
      <div className="gold-rule" />
      <section className="py-20 sm:py-24 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="max-w-2xl mb-10">
            <h2 className="font-serif text-3xl sm:text-4xl font-bold mb-3">The courts belong to everyone</h2>
            <p className="text-gray-400 text-lg leading-relaxed">
              From your High Court to the Supreme Court, justice is your right. Lawgic helps you understand the way there.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-5">
            {COURTS.map((c) => (
              <figure key={c.name}>
                <div className="frame p-[5px]"><div className="cut-clip relative overflow-hidden">
                  <img
                    src={c.photo} width={c.width} height={c.height} loading="lazy"
                    alt={`${c.name}, ${c.place}`}
                    className="w-full aspect-[3/2] object-cover"
                  />
                  <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/90 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-5">
                    <h3 className="font-serif text-xl font-semibold text-white">{c.name}</h3>
                    <p className="text-gray-200 text-sm">{c.place}</p>
                  </div>
                </div></div>
                <figcaption className="text-xs text-gray-400 mt-2 px-1">
                  Photo:{' '}
                  <a href={c.source} target="_blank" rel="noreferrer" className="underline hover:text-white">{c.by}, Wikimedia Commons</a>,{' '}
                  <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer" className="underline hover:text-white">CC BY-SA 4.0</a>, cropped and resized
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="text-gray-400 text-sm mt-5 px-1">Lawgic is independent and isn't connected with or endorsed by any court.</p>
          <div className="mt-16 min-h-[815px] sm:min-h-[660px] lg:min-h-[465px]">
            <Suspense fallback={null}><CourtCases /></Suspense>
          </div>
        </div>
      </section>

      <div className="gold-rule" />
      {/* Features */}
      <section className="py-20 sm:py-24 px-6">
        <div className="max-w-6xl mx-auto">
          <h2 className="font-serif text-3xl sm:text-4xl font-bold mb-3">Everything you need to take the next step</h2>
          <p className="text-gray-400 text-lg mb-12">Made for Indian law, and for people who aren't lawyers.</p>
          <div className="frame p-px"><div className="cut-clip grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-800">
            {FEATURES.map(({ icon: Icon, title, desc, soon }) => (
              <div key={title} className="bg-[#0b0b0d] p-7">
                <Icon className="h-6 w-6 text-gold mb-4" strokeWidth={1.75} aria-hidden="true" />
                <h3 className="font-sans font-semibold text-white mb-2">
                  {title}
                  {soon && <span className="ml-2 whitespace-nowrap text-xs font-medium text-gray-400 border border-zinc-700 rounded-full px-2 py-0.5">Coming soon</span>}
                </h3>
                <p className="text-gray-400 text-sm leading-relaxed">{desc}</p>
              </div>
            ))}
          </div></div>
        </div>
      </section>

      {/* Everything inside */}
      <section className="pb-20 sm:pb-24 px-6">
        <div className="max-w-6xl mx-auto">
          <h2 className="font-serif text-3xl sm:text-4xl font-bold mb-3">See what's inside</h2>
          <p className="text-gray-400 text-lg mb-10">Choose an area of law to see its templates, courses and guides.</p>
          <div className="min-h-[745px] sm:min-h-[945px] lg:min-h-[516px]">
            <Suspense fallback={null}><LegalMap /></Suspense>
          </div>
        </div>
      </section>

      {/* Promises */}
      <div className="gold-rule" />
      <section className="py-16 sm:py-20 px-6 bg-zinc-950">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-[1fr_2fr] gap-10">
          <h2 className="font-serif text-3xl sm:text-4xl font-bold">Careful by design</h2>
          <div className="grid sm:grid-cols-3 gap-8">
            {PROMISES.map(({ icon: Icon, title, desc }) => (
              <div key={title}>
                <Icon className="h-5 w-5 text-gold mb-3" aria-hidden="true" />
                <h3 className="font-sans font-semibold mb-1.5">{title}</h3>
                <p className="text-gray-400 text-sm leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Legal domains */}
      <section className="py-16 px-6 border-t border-zinc-900">
        <div className="max-w-5xl mx-auto text-center">
          <h2 className="font-serif text-2xl font-bold mb-6">Ask about</h2>
          <div className="flex flex-wrap justify-center gap-2.5">
            {DOMAINS.map((domain) => (
              <span key={domain} className="frame frame-sm [--cut:8px] [--frame-cut:8px] text-gray-300 text-sm px-4 py-2">{domain}</span>
            ))}
          </div>
        </div>
      </section>

      {/* About */}
      <div className="gold-rule" />
      <section id="about" className="py-20 sm:py-24 px-6 bg-zinc-950">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          <div>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold mb-5">Why we built Lawgic</h2>
            <p className="text-gray-300 text-lg leading-relaxed mb-4">
              Getting justice shouldn't depend on already knowing the law, or knowing whom to ask.
            </p>
            <p className="text-gray-400 leading-relaxed">
              We started Lawgic to make India's justice system easier to reach. It explains your rights in plain words,
              in your own language, and helps you see what to do next.
            </p>
          </div>
          <div className="space-y-8">
          <div className="flex items-center gap-5 py-6 border-y border-zinc-800">
            <span aria-hidden="true" className="w-14 h-14 flex-shrink-0 rounded-full border border-gold/60 text-gold font-serif text-lg font-bold flex items-center justify-center">
              A1
            </span>
            <div>
              <h3 className="font-sans font-semibold text-white">LegalA1Associates</h3>
              <p className="text-gold text-sm">Founder and legal advisor</p>
              <p className="text-gray-400 text-sm mt-1">IIT alumni and advocates</p>
            </div>
          </div>
          <figure className="bg-white text-slate-800 rounded-md p-5 sm:p-7">
            <figcaption className="font-sans font-semibold text-slate-900 mb-5">
              Telangana High Court Advocates' Association
              <span className="block text-sm font-normal text-slate-600 mt-0.5">Member record of our advocate</span>
            </figcaption>
            <div className="flex flex-col sm:flex-row gap-6">
              <div className="w-32 flex-shrink-0">
                <img src={memberPhoto} alt="Our advocate in court dress, face blurred" width={373} height={526} loading="lazy" className="w-full h-auto rounded border border-slate-300" />
                <p className="mt-4 -rotate-3 rounded-full border-2 border-red-900 bg-red-50 text-red-900 text-center text-[11px] font-bold uppercase tracking-wide py-1">Life member</p>
              </div>
              <dl className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-x-5 gap-y-4 flex-1 content-start sm:border-l sm:border-dashed sm:border-slate-300 sm:pl-6">
                {MEMBER_RECORD.map(({ label, value }) => (
                  <div key={label}>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">{label}</dt>
                    <dd className="font-mono text-sm mt-1 pb-1 border-b border-slate-300">
                      <span aria-hidden="true">{value}</span>
                      <span className="sr-only">{value.replace(/•+/g, ' hidden ').trim()}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <p className="text-xs text-slate-600 mt-5">From the association's website, 1 January 2027. The face and private details are hidden.</p>
          </figure>
          </div>
        </div>
      </section>

      <div className="gold-rule" />
      {/* Pricing */}
      <section className="py-20 sm:py-24 px-6">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="font-serif text-3xl sm:text-4xl font-bold mb-3">Simple pricing</h2>
            <p className="text-gray-400">Start free, upgrade when you need more</p>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {PRICING.map((plan) => (
              <div
                key={plan.name}
                className={`frame flex flex-col p-7 ${plan.highlight ? 'frame-gold [--frame-bg:#fff] text-black' : 'text-white'}`}
              >
                <h3 className={`font-sans text-sm font-semibold mb-1 ${plan.highlight ? 'text-gray-600' : 'text-gray-400'}`}>{plan.name}</h3>
                <div className="flex items-baseline gap-2 mb-6">
                  <span className="font-serif text-4xl font-bold">{plan.price}</span>
                  <span className={`text-sm ${plan.highlight ? 'text-gray-600' : 'text-gray-400'}`}>{plan.period}</span>
                </div>
                <ul className="space-y-2.5 mb-8">
                  {plan.features.map((f) => (
                    <li key={f} className={`flex items-start gap-2 text-sm ${plan.highlight ? 'text-gray-700' : 'text-gray-300'}`}>
                      <Check className="h-4 w-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  to="/register"
                  className={`mt-auto cut-btn block text-center text-white py-2.5 text-sm font-semibold ${
                    plan.highlight ? '[--btn-bg:#000] [--btn-hover:#27272a]' : '[--btn-bg:#27272a] [--btn-hover:#3f3f46]'
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <div className="gold-rule" />
      <section className="relative overflow-hidden py-24 sm:py-32 px-6 text-center bg-[radial-gradient(50%_80%_at_50%_100%,rgba(201,168,76,0.14),transparent)]">
        <Suspense fallback={null}>
          <Rosette className="absolute left-1/2 top-1/2 w-[760px] max-w-none -translate-x-1/2 -translate-y-1/2 opacity-30 [mask-image:radial-gradient(closest-side,transparent_35%,#000_70%)]" />
        </Suspense>
        <div className="relative max-w-2xl mx-auto">
          <h2 className="font-serif text-3xl sm:text-4xl font-bold mb-4">Know where you stand today</h2>
          <p className="text-gray-400 mb-8">Understand your rights, see your options and prepare your next step.</p>
          <Link to="/register" className="cut-btn inline-block text-black font-semibold px-10 py-4">
            Start for free
          </Link>
        </div>
      </section>

      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-900 py-10 px-6">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-5 text-xs text-gray-400">
          <div>
            <span className="font-serif font-bold text-base text-white">Lawgic</span>
            <span className="ml-2">Agentic AI legal platform by IITians</span>
          </div>
          <p className="text-center max-w-md">
            Lawgic provides AI-assisted legal information, not legal advice. For complex matters, consult a qualified advocate.
          </p>
          <div className="flex flex-wrap justify-center items-center gap-4">
            <a href="mailto:legala1.associates@gmail.com" className="hover:text-white transition-colors">Contact us</a>
            <Link to="/cheque-bounce" className="hover:text-white transition-colors">Cheque bounce kit</Link>
            <Link to="/law-students" className="hover:text-white transition-colors">Law students</Link>
            <Link to="/sections" className="hover:text-white transition-colors">Old and new sections</Link>
            <Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-white transition-colors">Terms of Service</Link>
            <span>© {new Date().getFullYear()} Lawgic</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
