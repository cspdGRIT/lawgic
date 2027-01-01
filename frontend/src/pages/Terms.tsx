import { Link } from 'react-router-dom'

export default function Terms() {
  return (
    <div className="min-h-screen bg-black text-gray-300">
      <div className="max-w-3xl mx-auto px-6 py-16">
        <Link to="/" className="text-sm text-gray-400 hover:text-white transition-colors">← Back to Lawgic</Link>
        <h1 className="font-serif text-3xl font-bold text-white mt-6 mb-2">Terms of Service</h1>
        <p className="text-gray-400 text-sm mb-10">Last updated: December 2026</p>

        <div className="space-y-8 text-sm leading-relaxed">
          <section className="bg-red-950/40 border border-red-900 rounded-sm p-5">
            <h2 className="font-sans text-white font-semibold text-base mb-2">The most important thing to understand</h2>
            <p className="text-gray-300">
              Lawgic is an AI-assisted legal <em>information</em> tool. It is not a law firm, it does
              not provide legal advice, and using it does not create an attorney-client relationship
              between you and Lawgic or anyone associated with it. AI-generated case analysis, document
              drafts, and research summaries can be wrong, incomplete, or inapplicable to your specific
              situation. For any matter with real consequences — a court filing, a deadline, a
              contract you're about to sign — have a licensed advocate review it before you act.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">1. What Lawgic is</h2>
            <p className="text-gray-400">
              Lawgic provides AI case analysis, document generation, legal research, and lawyer
              matching for users in India. Some features are free; others draw on a monthly
              subscription quota or pay-per-use credits, described on our <Link to="/pricing" className="text-white underline underline-offset-4">Pricing page</Link>.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">2. Your account</h2>
            <p className="text-gray-400">
              You must provide accurate information when registering and keep your password
              confidential. You're responsible for activity under your account. You must be at least
              18 years old, or using the service with a parent/guardian's involvement, to register.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">3. Subscriptions, credits, and payment</h2>
            <p className="text-gray-400">
              Paid plans and credit packs are billed as described at time of purchase. Credit
              purchases made via UPI are confirmed manually and may take up to 24 hours to reflect
              in your account. Subscription plans auto-renew unless cancelled before the renewal date
              through your account settings. We don't offer refunds for AI queries, documents, or
              analyses already delivered, since the cost of generating them is incurred immediately —
              if something genuinely went wrong on our end (a failed generation you were still
              charged for), contact support and we'll make it right.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">4. Acceptable use</h2>
            <p className="text-gray-400 mb-2">You agree not to:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-gray-400">
              <li>Use Lawgic to generate documents intended to defraud, harass, or mislead another person or a court.</li>
              <li>Attempt to circumvent usage limits, scrape the service, or reverse-engineer the platform.</li>
              <li>Upload content that violates someone else's intellectual property or privacy rights.</li>
              <li>Misrepresent an AI-generated document as having been reviewed by a licensed advocate, if it hasn't been.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">5. Lawyer matching</h2>
            <p className="text-gray-400">
              Lawgic may suggest lawyers based on your case details. We don't guarantee the
              availability, quality, or outcome of any engagement with a matched lawyer — that
              relationship, and its terms, is between you and the lawyer directly.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">6. Limitation of liability</h2>
            <p className="text-gray-400">
              To the maximum extent permitted by Indian law, Lawgic and its operators are not liable
              for any loss arising from your reliance on AI-generated output, including missed
              deadlines, rejected filings, or adverse case outcomes. The service is provided "as is."
              Our total liability for any claim is limited to the amount you paid us in the 3 months
              before the claim arose.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">7. Termination</h2>
            <p className="text-gray-400">
              You can delete your account at any time. We may suspend or terminate accounts that
              violate these terms, including abuse of the AI systems or non-payment.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">8. Governing law</h2>
            <p className="text-gray-400">
              These terms are governed by the laws of India. Any dispute will be subject to the
              exclusive jurisdiction of the courts in the city where Lawgic is operated from.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">9. Changes</h2>
            <p className="text-gray-400">
              We may update these terms as the product changes. Continued use after an update means
              you accept the revised terms. Material changes will be flagged on this page.
            </p>
          </section>

          <section>
            <h2 className="font-sans text-white font-semibold text-base mb-2">Contact</h2>
            <p className="text-gray-400">
              Questions about these terms: <a href="mailto:legala1.associates@gmail.com" className="text-white underline underline-offset-4">legala1.associates@gmail.com</a>
            </p>
          </section>

          <p className="text-gray-400 text-xs italic pt-4 border-t border-zinc-900">
            This is a working draft prepared for launch and has not yet been reviewed by a qualified
            lawyer on Lawgic's behalf. Treat it as a strong starting point, not a final, attorney-
            reviewed document — get that review before relying on it in a dispute.
          </p>
        </div>
      </div>
    </div>
  )
}
