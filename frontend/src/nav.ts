export type NavItem = { id: string; path: string; label: string; perm?: string; hint: string }

export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Me',
    items: [
      { id: 'mystatus', path: '/me', label: 'My status', perm: 'read:self', hint: 'Your offers, record and tips' },
    ],
  },
  {
    group: 'Insights',
    items: [
      { id: 'briefing', path: '/', label: 'Overview', perm: 'read:aggregates', hint: 'Season summary and headline numbers' },
      { id: 'cohorts', path: '/cohorts', label: 'Cohorts', perm: 'read:aggregates', hint: 'Rates by department, CGPA, internships' },
      { id: 'evidence', path: '/evidence', label: 'Evidence', perm: 'read:aggregates', hint: 'Significance tests and the model' },
      { id: 'outlook', path: '/outlook', label: 'Outlook', perm: 'read:aggregates', hint: 'Next-batch forecast and backtest' },
      { id: 'reports', path: '/reports', label: 'Insight reports', perm: 'read:insights', hint: 'Generated findings and recommendations' },
    ],
  },
  {
    group: 'Operations',
    items: [
      { id: 'support', path: '/support', label: 'Support list', perm: 'read:at_risk', hint: 'Current-batch students to check in with' },
      { id: 'students', path: '/students', label: 'Students', perm: 'read:students', hint: 'Search, inspect, record offers' },
      { id: 'intake', path: '/intake', label: 'Upload results', perm: 'upload', hint: 'Upload and validate CSV files' },
    ],
  },
  {
    group: 'Admin',
    items: [
      { id: 'controls', path: '/controls', label: 'Audit & settings', perm: 'admin:audit', hint: 'Audit trail, settings, access' },
    ],
  },
  {
    group: 'Help',
    items: [
      { id: 'about', path: '/about', label: 'About & terms', hint: 'How it works and what each word means' },
      { id: 'feedback', path: '/feedback', label: 'Feedback', hint: 'Tell us what works' },
    ],
  },
]
