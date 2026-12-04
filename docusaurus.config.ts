import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

const config: Config = {
  scripts: [{src: '/js/lmctl-copy.js', defer: true}, {src: '/site.js', defer: true}],
  title: 'lmctl',
  tagline:
    'Teamfile-driven AI-agent coordination for structured, local-first automation.',
  favicon: 'img/favicon.svg',

  url: process.env.SITE_URL ?? 'https://lmctl.com',
  baseUrl: '/lmctl/',
  trailingSlash: false,

  organizationName: 'lmctl',
  projectName: 'lmctl',

  onBrokenLinks: 'throw',
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          routeBasePath: 'docs',
          editUrl: undefined,
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    [
      require.resolve('@easyops-cn/docusaurus-search-local'),
      {
        hashed: true,
        indexDocs: true,
        indexBlog: false,
        indexPages: true,
        language: ['en'],
      },
    ],
  ],

  themeConfig: {
    image: 'img/lmctl-social-card.svg',
    announcementBar: {
      id: 'docs-target-lmctl-0-2-11',
      content:
        'These docs describe @lmctl-ai/lmctl 0.2.11. Run npm install -g @lmctl-ai/lmctl@latest --prefer-online and lmctl --version before following command examples.',
      backgroundColor: '#edf5ff',
      textColor: '#172033',
      isCloseable: false,
    },
    navbar: {
      title: 'lmctl',
      logo: {
        alt: 'lmctl',
        src: 'img/logo.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'whySidebar',
          position: 'left',
          label: 'Why lmctl',
        },
        {
          type: 'docSidebar',
          sidebarId: 'tutorialSidebar',
          position: 'left',
          label: 'Tutorials',
        },
        {
          type: 'docSidebar',
          sidebarId: 'manualsSidebar',
          position: 'left',
          label: 'Manuals / Reference',
        },
        {
          to: '/docs/glossary',
          label: 'Glossary',
          position: 'left',
        },
        {
          to: '/docs/skills',
          label: 'Skills',
          position: 'left',
        },
        {
          to: '/docs/troubleshooting',
          label: 'Troubleshooting',
          position: 'left',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Docs',
          items: [
            {
              label: 'Tutorials',
              to: '/docs/tutorials/install-first-run',
            },
            {
              label: 'Manuals / Reference',
              to: '/docs/manuals/concepts-glossary',
            },
            {
              label: 'Skills',
              to: '/docs/skills',
            },
            {
              label: 'Troubleshooting',
              to: '/docs/troubleshooting',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} lmctl.`,
    },
    prism: {
      theme: require('prism-react-renderer').themes.github,
      darkTheme: require('prism-react-renderer').themes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
