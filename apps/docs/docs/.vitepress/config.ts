import { defineConfig } from 'vitepress'

export default defineConfig({
  base: '/docs/',
  title: 'Fresh Nest Co. Guide',
  description: 'Internal operations and staff workspace guides for Fresh Nest Co.',
  appearance: false,
  cleanUrls: false,
  ignoreDeadLinks: false,
  lastUpdated: false,
  head: [
    ['meta', { name: 'robots', content: 'noindex, nofollow' }],
    ['link', { rel: 'icon', type: 'image/png', href: '/favicon-32x32.png' }],
  ],
  themeConfig: {
    search: {
      provider: 'local',
      options: {
        locales: {
          fr: {
            translations: {
              button: {
                buttonText: 'Rechercher',
                buttonAriaLabel: 'Rechercher dans le guide',
              },
              modal: {
                noResultsText: 'Aucun résultat trouvé',
                resetButtonTitle: 'Effacer la recherche',
                footer: {
                  selectText: 'pour sélectionner',
                  navigateText: 'pour naviguer',
                  closeText: 'pour fermer',
                },
              },
            },
          },
        },
      },
    },
  },
  locales: {
    root: {
      label: 'English',
      lang: 'en-CA',
      title: 'Fresh Nest Co. Guide',
      description: 'Internal Operations & Staff Workspace User Guide',
      themeConfig: {
        nav: [
          { text: 'Admin & Ops', link: '/admin/getting-started' },
          { text: 'Staff Workspace', link: '/staff/' },
          { text: 'Back to Ops Hub', link: 'https://ops.freshnestco.ca/today', target: '_self' },
        ],
        sidebar: {
          '/admin/': [
            {
              text: 'Admin & Operations',
              items: [
                { text: 'Getting Started & Roles', link: '/admin/getting-started' },
                { text: 'Today & Sales Pipeline', link: '/admin/today-and-leads' },
                { text: 'Bookings, Checklists & Agreements', link: '/admin/bookings-and-agreements' },
                { text: 'Schedule, Live Board & Capacity', link: '/admin/schedule-and-capacity' },
                { text: 'Timesheets & Auto-Approve', link: '/admin/timesheets-and-auto-approve' },
                { text: 'Payroll, Invoicing & Feedback', link: '/admin/payroll-and-invoicing' },
                { text: 'Team, Staff & Attendance', link: '/admin/team-and-attendance' },
                { text: 'Website, Gallery & Settings', link: '/admin/website-and-settings' },
              ],
            },
            {
              text: 'Staff Workspace',
              items: [
                { text: 'Staff Guide (EN)', link: '/staff/' },
                { text: 'Guide du personnel (FR)', link: '/fr/staff/' },
              ],
            },
          ],
          '/staff/': [
            {
              text: 'Staff Workspace',
              items: [
                { text: 'Getting Started & My Leads', link: '/staff/' },
                { text: 'Version française', link: '/fr/staff/' },
              ],
            },
          ],
        },
        outline: {
          level: [2, 3],
          label: 'On this page',
        },
        docFooter: {
          prev: 'Previous page',
          next: 'Next page',
        },
        returnToTopLabel: 'Back to top',
        sidebarMenuLabel: 'Menu',
      },
    },
    fr: {
      label: 'Français',
      lang: 'fr-CA',
      title: 'Guide Fresh Nest Co.',
      description: 'Guide d’utilisation de l’espace personnel Fresh Nest Co.',
      themeConfig: {
        nav: [
          { text: 'Espace personnel', link: '/fr/staff/' },
          { text: 'Guide Admin (EN)', link: '/admin/getting-started' },
          { text: 'Retour à Ops', link: 'https://ops.freshnestco.ca/me/leads', target: '_self' },
        ],
        sidebar: {
          '/fr/': [
            {
              text: 'Espace personnel',
              items: [
                { text: 'Guide du personnel (FR)', link: '/fr/staff/' },
                { text: 'Staff Guide (EN)', link: '/staff/' },
              ],
            },
          ],
        },
        outline: {
          level: [2, 3],
          label: 'Sur cette page',
        },
        docFooter: {
          prev: 'Page précédente',
          next: 'Page suivante',
        },
        returnToTopLabel: 'Haut de page',
        sidebarMenuLabel: 'Menu',
      },
    },
  },
})
