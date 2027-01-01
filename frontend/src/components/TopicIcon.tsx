import {
  BookOpen, Building2, FileSearch, Gavel, HardHat, House, IndianRupee, Laptop, Rocket, Scale, ShieldCheck, ShoppingCart, Siren, Users, type LucideIcon,
} from 'lucide-react'

// Keyed by rights guide slug and course id
const ICONS: Record<string, LucideIcon> = {
  'police-stop-arrest': Siren,
  'tenant-rights': House,
  'workplace-harassment': Building2,
  'consumer-rights': ShoppingCart,
  'domestic-violence': ShieldCheck,
  'cheque-bounce': IndianRupee,
  'right-to-information': FileSearch,
  'wage-labour-rights': HardHat,
  'know-your-rights': Scale,
  'cheque-bounce-law': IndianRupee,
  'startup-legal': Rocket,
  'criminal-procedure': Gavel,
  'family-law': Users,
  'property-law': House,
  'labour-law': HardHat,
  'cyber-law': Laptop,
  'rti-mastery': FileSearch,
}

export default function TopicIcon({ id, className }: { id: string; className?: string }) {
  const Icon = ICONS[id] ?? BookOpen
  return <Icon className={className} strokeWidth={1.5} aria-hidden="true" />
}
