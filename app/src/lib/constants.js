// The four pillars of the SafePlate Trust Score, with the problems residents reported in our research
export const PILLARS = [
  {
    key: 'food', positives: [['tasty', 'Tasty food'], ['good_variety', 'Good variety'], ['home_style', 'Home-style taste'], ['clean_water', 'Clean RO water'], ['meals_on_time', 'Meals on time']], label: 'Food', icon: '🥘', color: '#E07A1F',
    question: 'How is the food?',
    issues: [
      ['oily', 'Too oily'], ['less_variety', 'Same menu daily'], ['thick_chapati', 'Thick / hard chapatis'],
      ['stale_food', 'Stale food'], ['bad_water', 'Drinking water not safe'],
    ],
  },
  {
    key: 'hygiene', positives: [['clean_rooms', 'Clean rooms'], ['clean_washrooms', 'Clean washrooms'], ['daily_cleaning', 'Daily cleaning'], ['no_pests', 'No pests'], ['clean_kitchen_ok', 'Clean kitchen']], label: 'Hygiene', icon: '🧹', color: '#0E7C66',
    question: 'How clean is the PG?',
    issues: [
      ['dirty_linen', 'Dirty mats / curtains'], ['dust', 'Dusty rooms'], ['cockroaches', 'Cockroaches'],
      ['rats', 'Rats'], ['ants_lizards', 'Ants / lizards'], ['dirty_kitchen', 'Dirty kitchen'], ['dirty_washrooms', 'Dirty washrooms'],
    ],
  },
  {
    key: 'amenities', positives: [['good_wifi', 'Good Wi-Fi'], ['washing_machine_ok', 'Washing machine works'], ['power_backup_ok', 'Power backup'], ['quick_repairs', 'Quick repairs'], ['helpful_staff', 'Helpful owner / staff']], label: 'Amenities', icon: '🛠️', color: '#3B5BDB',
    question: 'How are the facilities & service?',
    issues: [
      ['no_washing_machine', 'Washing machine issues'], ['no_fridge', 'No / broken fridge'], ['no_parking', 'No parking'],
      ['slow_service', 'Slow service'], ['repairs_pending', 'Repairs never done'], ['bad_wifi', 'Wi-Fi drops'], ['power_cuts', 'Power cuts, no backup'],
    ],
  },
  {
    key: 'security', positives: [['safe_women', 'Safe for women'], ['cctv_works', 'CCTV works'], ['guard_present', 'Guard at gate'], ['safe_area', 'Safe area'], ['secure_entry', 'Secure entry / locks']], label: 'Security', icon: '🔒', color: '#B42318',
    question: 'How safe do you feel?',
    issues: [
      ['unsafe_women', 'Not safe for women'], ['cctv_broken', 'CCTV not working'], ['unsafe_area', 'Area feels unsafe'],
      ['no_guard', 'No guard / open gate'],
    ],
  },
]
export const ISSUE_LABEL = Object.fromEntries(PILLARS.flatMap(p => [...p.issues, ...p.positives]))
export const POSITIVE = new Set(PILLARS.flatMap(p => p.positives.map(([k]) => k)))

export const AMENITIES = [
  ['wifi', 'Wi-Fi'], ['ac', 'AC'], ['ro_water', 'RO water'], ['washing_machine', 'Washing machine'], ['fridge', 'Fridge'],
  ['parking', 'Parking'], ['cctv', 'Working CCTV'], ['guard', 'Security guard'], ['housekeeping', 'Daily cleaning'],
  ['power_backup', 'Power backup'], ['geyser', 'Geyser'], ['meals', 'Meals included'],
]
export const AMENITY_LABEL = Object.fromEntries(AMENITIES)

// Team audit checklist used during the physical visit
export const CHECKLIST = [
  ['kitchen_clean', 'Kitchen clean on visit'], ['ro_serviced', 'RO serviced in last 3 months'], ['pest_control', 'Pest control in last 3 months'],
  ['menu_displayed', 'Weekly menu displayed'], ['cctv_working', 'CCTV working (checked)'], ['fire_safety', 'Fire extinguisher present'], ['power_backup', 'Electricity backup working (inverter / DG)'],
  ['washroom_clean', 'Washrooms clean'], ['owner_responsive', 'Owner / manager on-site'],
  ['owner_proof', 'Owner / lease proof checked (bill, agreement or ID)'],
]

// meal plans an owner can choose (Admin can still type anything else)
export const MEAL_OPTIONS = ['Breakfast + Dinner', 'Breakfast + Dinner + paid lunch', 'All 3 meals', 'Dinner only', 'No meals']

export const GENDER_LABEL = { boys: 'Boys', girls: 'Girls', coed: 'Co-ed' }

export const scoreColor = (s) => (s == null ? '#98A2B3' : s >= 4 ? '#0E7C66' : s >= 3 ? '#B7791F' : '#B42318')
export const rupees = (n) => (n == null ? '' : '₹' + Number(n).toLocaleString('en-IN'))
export const rentText = (p) =>
  p.rent_min ? (p.rent_max && p.rent_max !== p.rent_min ? `${rupees(p.rent_min)}–${rupees(p.rent_max)}` : rupees(p.rent_min)) + '/mo' : null

// owner request progress (shown to owners and the team)
// free beds, as last updated by the verified owner (hidden after 30 days without an update)
export function vacancyText(p) {
  if (p?.beds_free == null || !p.owner_updated_at) return null
  if (Date.now() - new Date(p.owner_updated_at).getTime() > 30 * 864e5) return null
  if (p.beds_free === 0) return 'Full right now'
  const from = p.free_from && new Date(p.free_from) > new Date() ? ' from ' + new Date(p.free_from).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ' now'
  return `${p.beds_free} bed${p.beds_free > 1 ? 's' : ''} free${from}`
}

export const OWNER_STEPS = [
  ['new', 'Request received', 'We have your details.'],
  ['contacted', 'Call done', 'Our team has spoken with you.'],
  ['visit_scheduled', 'Visit scheduled', 'We will check kitchen, water, hygiene and security.'],
  ['verified', 'Verified ✓', 'Your PG shows the SafePlate badge and appears first.'],
]
export const VISIT_TIMES = ['Weekday morning', 'Weekday evening', 'Weekend']
export const DEMAND_MIN = 20 // only show "people searching your area" once numbers are meaningful

// Emails are partly hidden in the app (ka*****15@gmail.com). The team account and the admin panel see them in full.
export const TEAM_EMAIL = 'safeplateindia.team@gmail.com'
export function showEmail(email, viewer) {
  if (!email) return ''
  if (String(viewer || '').toLowerCase() === TEAM_EMAIL) return email
  const [local, domain] = String(email).split('@')
  const masked = local.length <= 4 ? local[0] + '***' : local.slice(0, 2) + '*****' + local.slice(-2)
  return domain ? masked + '@' + domain : masked
}
