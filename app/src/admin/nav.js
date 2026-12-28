// Navigation inside the separate team admin site (safeplateteam.github.io/safeplate/admin/)
// '/'            → back to the customer app
// '/admin'       → admin home
// '/poster/:id'  → QR poster (team only)
export const go = (to) => {
  if (to === '/' || to === '') { window.location.href = '../#/'; return }
  const h = to === '/admin' ? '#/' : '#' + to
  if (window.location.hash !== h) window.location.hash = h
}
