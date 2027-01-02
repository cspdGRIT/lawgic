import { Link } from 'react-router-dom'

export default function Privacy() {
  return (
    <div className="min-h-screen bg-black text-gray-300">
      <div className="max-w-3xl mx-auto px-6 py-16">
        <Link to="/" className="text-sm text-gray-400 hover:text-white transition-colors">← Back to Lawgic</Link>
        <h1 className="font-serif text-3xl font-bold text-white mt-6 mb-2">Privacy Policy</h1>
        <p className="text-gray-400 text-sm mb-10">Last updated: January 2027</p>

        <div className="space-y-8 text-sm leading-relaxed">
          <p className="text-gray-400">
            Lawgic ("we", "us", "the App") provides AI-assisted legal information, document drafting,
            and lawyer-matching for users in India. This policy explains what we collect, why, and
            what rights you have over it. It's written to be read, not just published — if anything
            here is unclear, contact us using the details at the end.
          </p>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">What we collect</h2>
            <ul className="list-disc pl-5 space-y-1.5 text-gray-400">
              <li><span className="text-gray-300">Account details</span> — name, email, phone number, and a hashed (never plain-text) password.</li>
              <li><span className="text-gray-300">Content you submit</span> — case descriptions, documents you generate, questions you ask the AI assistant, and any files you choose to upload.</li>
              <li><span className="text-gray-300">OTP codes</span> sent to your phone number for mobile sign-in — these are short-lived and single-use.</li>
              <li><span className="text-gray-300">Payment records</span> for subscriptions and credit purchases. We do not store your card or UPI PIN — payments are handled by Razorpay or via direct UPI transfer, and we only keep the transaction reference and amount.</li>
              <li><span className="text-gray-300">Usage data</span> — which features you use and how often, to improve the product and enforce plan limits.</li>
              <li><span className="text-gray-300">Visit counts</span> — daily totals of how many times our public pages are opened and the cheque bounce calculator is used. They contain no name, IP address, cookie or other detail about you. Your browser only remembers, until you close the tab, that it has been counted.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">How we use it</h2>
            <p className="text-gray-400">
              To provide the service you asked for: running your case through our AI analysis, drafting
              documents, matching you with lawyers, sending OTP codes and deadline reminders, and
              billing you correctly for what you use. Case content you submit for AI analysis is sent
              to our AI infrastructure providers (currently Groq and Anthropic) to generate a response.
              It is processed to answer your query — review each provider's own terms if you want
              details on how they individually handle data in transit.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">What we don't do</h2>
            <p className="text-gray-400">
              We don't sell your data to anyone. We don't share your case content with third parties
              except the AI providers necessary to generate your response, and lawyers you explicitly
              choose to connect with through the platform. We don't use your submitted case content to
              train our own models.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">A note on sensitive situations</h2>
            <p className="text-gray-400">
              If you use the Domestic Violence Quick-Exit feature, using it only closes the browser
              tab — it does not delete anything you've already submitted, and your account's case data
              is stored the same way as any other case. If that distinction matters to your safety,
              avoid entering identifying details you wouldn't want retained, and talk to NALSA or a
              local support organization directly for anything time-sensitive.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">Data retention</h2>
            <p className="text-gray-400">
              We keep your account and case data for as long as your account is active. If you delete
              your account, we remove your personal data within 90 days, except where we're legally
              required to keep transaction records longer (Indian tax and financial regulations
              typically require 6-8 years of payment records).
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">Your rights</h2>
            <p className="text-gray-400">
              Under India's Digital Personal Data Protection Act, 2023, you can ask us to show you
              what data we hold on you, correct it, or delete your account and associated data
              entirely. Email us (below) to exercise any of these — we'll respond within 30 days.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">Changes to this policy</h2>
            <p className="text-gray-400">
              If we materially change how we handle your data, we'll update the date at the top of
              this page and, for significant changes, notify you by email.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">Contact</h2>
            <p className="text-gray-400">
              Questions about this policy or your data: <a href="mailto:legala1.associates@gmail.com" className="text-white underline underline-offset-4">legala1.associates@gmail.com</a>
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
