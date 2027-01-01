import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Zap, Shield, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { paymentsAPI } from '../lib/api';
import { useAuthStore } from '../store';
import type { Plan, Subscription } from '../types';

declare global {
  interface Window {
    Razorpay: new (opts: Record<string, unknown>) => { open(): void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (document.getElementById('razorpay-sdk')) { resolve(true); return; }
    const s = document.createElement('script');
    s.id = 'razorpay-sdk';
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

const PLAN_ICONS: Record<string, React.ReactNode> = {
  free:  <Shield className="w-6 h-6" />,
  pro:   <Zap className="w-6 h-6" />,
  firm:  <Star className="w-6 h-6" />,
};

const BUTTON = 'cut-btn block w-full text-center py-2.5 text-sm font-semibold';

export default function Pricing() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [upgrading, setUpgrading] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  const { data: plansData } = useQuery({
    queryKey: ['plans'],
    queryFn: paymentsAPI.plans,
  });

  const { data: subData } = useQuery<Subscription>({
    queryKey: ['subscription'],
    queryFn: paymentsAPI.subscription,
    enabled: !!user,
  });

  const verifyMutation = useMutation({
    mutationFn: paymentsAPI.verify,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      showToast(`Upgraded to ${data.plan.toUpperCase()} plan!`, true);
    },
    onError: () => showToast('Payment verification failed. Contact support.', false),
  });

  const cancelMutation = useMutation({
    mutationFn: paymentsAPI.cancel,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      showToast('Subscription cancelled. Access continues until period end.', true);
    },
  });

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  }

  async function handleUpgrade(plan: Plan) {
    if (!user) { window.location.href = '/login'; return; }
    setUpgrading(plan.id);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) { showToast('Failed to load Razorpay SDK', false); return; }

      const order = await paymentsAPI.createOrder(plan.id);

      const rzp = new window.Razorpay({
        key: order.razorpay_key_id,
        amount: order.amount,
        currency: order.currency,
        name: order.name,
        description: order.description,
        order_id: order.order_id,
        prefill: order.prefill,
        theme: { color: '#8a7335' },
        handler: async (response: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) => {
          await verifyMutation.mutateAsync({
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
        },
      });
      rzp.open();
    } catch {
      showToast('Failed to initiate payment', false);
    } finally {
      setUpgrading(null);
    }
  }

  const isExplorer = user?.user_type === 'explorer';
  const currentPlan = subData?.plan ?? 'free';
  const plans: Plan[] = plansData?.plans ?? [];
  // /subscription includes razorpay_key_id only when RAZORPAY_KEY_ID is actually set
  // server-side — without it /create-order 501s. Stay enabled while logged out or
  // still loading (unknown) so the existing "click -> redirect to /login" flow isn't
  // disrupted; only disable once we positively know payments aren't configured.
  const razorpayConfigured = !user || !subData || !!subData.razorpay_key_id;

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-[calc(var(--banner-h)+1.5rem)] right-6 z-50 px-5 py-3 rounded-sm shadow-lg text-white text-sm font-medium ${toast.ok ? 'bg-green-700' : 'bg-red-700'}`}>
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="text-center mb-10">
        <h1 className="font-serif text-3xl font-bold text-white">Simple, transparent pricing</h1>
        <p className="mt-2 text-gray-400">Start free. Upgrade when you need more.</p>
        {subData && currentPlan !== 'free' && (
          <div className="mt-3 inline-flex items-center gap-2 border border-gold/60 text-gold text-sm px-4 py-1.5 rounded-sm">
            <Zap className="w-3.5 h-3.5" />
            Current plan: <strong>{currentPlan.toUpperCase()}</strong>
            {subData.current_period_end && (
              <span className="text-gray-300">
                · renews {new Date(subData.current_period_end).toLocaleDateString('en-IN')}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Plan cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {plans.map((plan) => {
          const isCurrent = plan.id === currentPlan;
          const isDowngrade = ['pro', 'firm'].indexOf(plan.id) < ['pro', 'firm'].indexOf(currentPlan);
          const light = !!plan.popular;
          const muted = light ? 'text-gray-600' : 'text-gray-400';
          const main = light ? '[--btn-bg:#000] [--btn-hover:#27272a] text-white' : 'text-black';
          const other = light ? '[--btn-bg:#e5e7eb] [--btn-hover:#d1d5db] text-black' : 'cut-btn-dark text-white';
          return (
            <div
              key={plan.id}
              className={`frame flex flex-col p-7 ${light ? 'frame-gold [--frame-bg:#fff] text-black' : 'text-white'}`}
            >
              {plan.popular && (
                <div className="absolute top-7 right-7 bg-black text-white text-xs font-semibold px-3 py-1 rounded-sm">
                  Most popular
                </div>
              )}

              {/* Icon + name */}
              <div className={`mb-4 ${light ? 'text-[#8a7335]' : 'text-gold'}`}>
                {PLAN_ICONS[plan.id]}
              </div>

              <div className="mb-1">
                <h2 className="text-xl font-bold">{plan.name}</h2>
                <p className={`text-sm ${muted}`}>{plan.tagline}</p>
              </div>

              <div className="my-4">
                <span className="font-serif text-4xl font-bold">
                  {plan.price_inr === 0 ? '₹0' : `₹${plan.price_inr.toLocaleString('en-IN')}`}
                </span>
                <span className={`${muted} text-sm ml-1`}>/{plan.billing}</span>
              </div>

              <ul className="space-y-2 mb-6 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm">
                    <Check className="w-4 h-4 mt-0.5 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>

              {isExplorer && plan.price_inr === 0 ? (
                <Link to="/register" className={`${BUTTON} ${other}`}>
                  Create a free account
                </Link>
              ) : plan.price_inr > 0 && !isCurrent && user && (!razorpayConfigured || !user.has_login) ? (
                <Link
                  to={`/access-pending?plan=${plan.id}`}
                  className={`${BUTTON} ${main}`}
                >
                  Request {plan.name}
                </Link>
              ) : isCurrent ? (
                <div className={`w-full text-center py-2.5 rounded-sm border font-medium text-sm ${muted} ${light ? 'border-gray-300' : 'border-zinc-700'}`}>
                  Current plan
                </div>
              ) : plan.price_inr === 0 ? (
                isDowngrade ? (
                  <button
                    onClick={() => cancelMutation.mutate()}
                    disabled={cancelMutation.isPending}
                    className={`${BUTTON} ${other}`}
                  >
                    {cancelMutation.isPending ? 'Cancelling...' : 'Cancel subscription'}
                  </button>
                ) : (
                  <div className={`w-full text-center py-2.5 text-sm ${muted}`}>
                    Free forever
                  </div>
                )
              ) : (
                <>
                  <button
                    onClick={() => handleUpgrade(plan)}
                    disabled={upgrading === plan.id}
                    className={`${BUTTON} ${main} disabled:opacity-60 disabled:cursor-not-allowed`}
                  >
                    {upgrading === plan.id ? 'Loading...' : isCurrent ? 'Current plan' : `Upgrade to ${plan.name}`}
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer note */}
      <p className="text-center text-xs text-gray-400 mt-8">
        Payments processed securely by Razorpay · GST included · Cancel anytime
      </p>
    </div>
  );
}
