import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import variablePlaceholder from './src/plugins/variable-placeholder';
import llmsTxtGenerator from './src/plugins/llms-txt-generator';
import versionNoindex from './src/plugins/version-noindex';
import robotsTxtGenerator from './src/plugins/robots-txt-generator';
import faqSchema from './src/plugins/faq-schema';
import stripNulBytes from './src/plugins/strip-nul-bytes';
import { resolveLastmod } from './src/plugins/sitemap-lastmod';
import { resolveLastVersion, stableVersionAliasPath } from './src/site-versions';
import versions from './versions.json';

// Prism theme: our light mode uses a dark code-block background.
// Use a dark token palette (dracula) to keep contrast, and only override plain bg/fg.
const greptimePrismLightTheme = {
  ...prismThemes.dracula,
  plain: {
    ...prismThemes.dracula.plain,
    backgroundColor: '#473460',
    color: '#ffffff',
  },
};

const greptimePrismDarkTheme = {
  ...prismThemes.dracula,
  plain: {
    ...prismThemes.dracula.plain,
    backgroundColor: '#2d1f3a',
    color: '#ffffff',
  },
};

const locale = process.env.DOC_LANG || 'en';
const biel_project_id = process.env.BIEL_PROJECT_ID;
const isLinkCheck = process.env.DOCS_LINK_CHECK === 'true';

// Shared between docs preset and llms plugin to keep exclusions in sync
const docsExcludePatterns = [
  'db-cloud-shared/**',
  'user-guide/client-libraries/template.md',
  'getting-started/quick-start/quick-start-template.md',
  '**/template.md',
  'user-guide/python-scripts/**',
  'user-guide/ingest-data/for-iot/grpc-sdks/template.md',
  'contributor-guide/datanode/python-scripts.md',
];

// For versioning commands, we need all locales available
// For building, we only need the current locale
const isVersioningCommand = process.argv.some(arg => 
  arg.includes('docs:version') || arg.includes('write-translations')
);
const availableLocales = isVersioningCommand ? ['en', 'zh'] : [locale];

// The version served at the site root: the newest one whose GreptimeDB release
// is GA, so a freshly cut pre-release version does not become the default.
const lastVersion = resolveLastVersion(versions);
// Every other version is served under a /<version>/ prefix.
const prefixedVersions = versions.filter(version => version !== lastVersion);
const linkCheckVersions = [
  'current',
  ...versions.filter(version => Number.parseInt(version, 10) >= 1),
];

const metaMap = {
  'en': [
    { name: 'keywords', content: 'time series database, open source time series database, time series data, observability database, open source observability database, observability tools, cloud native database, data observability, observability platform, edge database, IoT edge computing, edge cloud computing, log management, log aggregation, high cardinality, sql query examples, opentelemetry collector, GreptimeDB, opentelemetry, Greptime, open source database, log storage, traces storage, metrics, rust database, OpenTelemetry database' },
    { name: 'description', content: 'GreptimeDB is a cloud-native, real-time observability database for metrics, logs, and traces. Query them with SQL and PromQL, from edge devices to cloud clusters.' },
    { property: 'og:type', content: 'website' },
    { property: 'og:image', content: 'https://greptime.com/resource/greptime_home_thumbnail.png' },
    { property: 'og:title', content: 'GreptimeDB Documentation | Unified observability database' },
    { property: 'og:description', content: 'Discover how GreptimeDB unifies metrics, logs, and traces with SQL and PromQL. Fast, Efficient, and Real-Time.' },
    { property: 'twitter:card', content: 'summary_large_image' },
    { property: 'twitter:image', content: 'https://greptime.com/resource/greptime_home_thumbnail.png' },
    { name: 'msvalidate.01', content: 'BD813946F80D5B50E162932BF3FD0D49' }
  ],
  'zh': [
    { name: 'keywords', content: '时序数据库, 开源时序数据库, 时序数据, 可观测数据，可观测性数据库，可观测性工具, 云原生数据库, 数据可观测性, 可观测性平台, 边缘数据库, 物联网边缘计算, 边缘云计算, 日志管理, 日志聚合, 日志存储, 链路存储, PromQL 存储, 高基数, SQL查询示例, OpenTelemetry, OpenTelemetry 收集器, GreptimeDB, Greptime, Rust 数据库, 开源数据库, OpenTelemetry 数据库' },
    { name: 'description', content: 'GreptimeDB 是一款云原生的实时可观测性数据库，统一处理指标、日志和链路追踪数据，支持 SQL 和 PromQL 查询，可部署在边缘设备和云上集群。' },
    { property: 'og:type', content: 'website' },
    // og:url and twitter:url are intentionally omitted so Docusaurus
    // infers the correct per-page absolute URL from siteConfig.url
    // (i.e. https://docs.greptime.cn/... when building zh locale).
    { property: 'og:image', content: 'https://greptime.com/resource/greptime_home_thumbnail.png' },
    { property: 'og:title', content: 'GreptimeDB 文档 | 可观测性数据库' },
    { property: 'og:description', content: '了解 GreptimeDB 如何通过 SQL 和 PromQL 统一处理指标、日志和链路追踪。快速、高效、实时。' },
    { property: 'twitter:card', content: 'summary_large_image' },
    { property: 'twitter:image', content: 'https://greptime.com/resource/greptime_home_thumbnail.png' },
    { name: 'msvalidate.01', content: 'BD813946F80D5B50E162932BF3FD0D49' }
  ]
};

/** Pin biel-search CDN — @latest can introduce WS protocol regressions (e.g. isPartial on undefined). */
const BIEL_SEARCH_VERSION = '0.1.65';

const bielMetaMap = {
  'en': {
    project: biel_project_id,
    headerTitle: 'Greptime AI',
    bielButtonText: "Ask AI",
    version: BIEL_SEARCH_VERSION,
    buttonStyle: 'dark',
    sourcesText: 'Related Documents',
    inputPlaceholderText: 'Ask a question about Greptime...',
    expandButtonText: 'Expand',
    collapseButtonText: 'Collapse',
    footerText: 'AI-generated answers may contain errors. <br> You can also communicate with engineers through <b><a href="https://github.com/orgs/GreptimeTeam/discussions">Github Discussions</a></b> or join <a href="https://greptime.com/slack">Slack community</a>.',
    welcomeMessage: 'Every answer links to the documentation pages it is based on. Where the documentation is silent, the answer says so instead of guessing.'
  },
  'zh': {
    project: biel_project_id,
    headerTitle: 'Greptime AI',
    bielButtonText: "向 AI 提问",
    version: BIEL_SEARCH_VERSION,
    buttonStyle: 'dark',
    sourcesText: '相关文档',
    inputPlaceholderText: '请输入和 Greptime 相关的问题...',
    expandButtonText: '放大',
    collapseButtonText: '还原',
    footerText: 'AI 生成的答案可能包含错误。<br> 添加微信 <b>greptime</b> 加入技术交流群，也可以在 <b><a href="https://github.com/orgs/GreptimeTeam/discussions">Github Discussions</a></b> 或 <a href="https://greptime.com/slack">Slack 社区</a>与工程师沟通。',
    welcomeMessage: '每条回答都会附上所依据的文档页面链接。文档没有覆盖的内容，回答会直接说明，不作推测。',
  }
};

const titleMap = {
  'en': 'GreptimeDB Documentation',
  'zh': 'GreptimeDB 文档'
};

// Preconnect / dns-prefetch hints: give the browser a head start on the
// handful of cross-origin domains every page hits. Algolia DocSearch
// registers its own preconnect automatically, so we don't duplicate it.
const preconnectHintsMap = {
  'en': [
    { tagName: 'link', attributes: { rel: 'preconnect', href: 'https://www.googletagmanager.com', crossorigin: 'anonymous' } },
    { tagName: 'link', attributes: { rel: 'preconnect', href: 'https://cdn.jsdelivr.net', crossorigin: 'anonymous' } },
    { tagName: 'link', attributes: { rel: 'dns-prefetch', href: 'https://greptime.com' } },
  ],
  'zh': [
    { tagName: 'link', attributes: { rel: 'preconnect', href: 'https://hm.baidu.com', crossorigin: 'anonymous' } },
    { tagName: 'link', attributes: { rel: 'preconnect', href: 'https://cdn.jsdelivr.net', crossorigin: 'anonymous' } },
    { tagName: 'link', attributes: { rel: 'dns-prefetch', href: 'https://greptime.cn' } },
  ],
};

const taglineMap = {
  'en': 'The open-source observability database for metrics, logs, traces, and wide events.',
  'zh': '为指标、日志、链路和宽事件打造的开源可观测性数据库。'
};

const hostMap = {
  'en': 'https://greptime.com',
  'zh': 'https://greptime.cn'
};

const urlMap = {
  'en': 'https://docs.greptime.com',
  'zh': 'https://docs.greptime.cn'
};

const algoliaMap = {
  'en': {
    // The application ID provided by Algolia
    appId: 'SRGB68Y6CW',

    // Public API key: it is safe to commit it
    apiKey: 'eacb3d367f08bb200e8dbfc2470984d8',

    indexName: 'greptime',

    // Optional: see doc section below
    contextualSearch: true,

    // Optional: Algolia search parameters
    searchParameters: {},

    // Optional: path for search page that enabled by default (`false` to disable it)
    searchPagePath: 'search',

    // Optional: whether the insights feature is enabled or not on Docsearch (`false` by default)
    insights: false,
  },
  'zh': {
    // The application ID provided by Algolia
    appId: 'SCVT6GSUZV',

    // Public API key: it is safe to commit it
    apiKey: '450bf5e5a3c1ecd3c4154530e25678c5',

    indexName: 'greptime',

    // Optional: see doc section below
    contextualSearch: true,

    // Optional: Algolia search parameters
    searchParameters: {},

    // Optional: path for search page that enabled by default (`false` to disable it)
    searchPagePath: 'search',

    // Optional: whether the insights feature is enabled or not on Docsearch (`false` by default)
    insights: false,
  }
};

const config: Config = {
  title: titleMap[locale],
  tagline: taglineMap[locale],
  favicon: '/favicon.ico',

  headTags: preconnectHintsMap[locale],

  // Set the production url of your site here
  url: urlMap[locale],
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl: '/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'greptime', // Usually your GitHub org/user name.
  projectName: 'docs', // Usually your repo name.

  onBrokenLinks: 'throw',
  onBrokenMarkdownLinks: isLinkCheck ? 'throw' : 'warn',
  onBrokenAnchors: isLinkCheck ? 'throw' : 'ignore',
  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: locale,
    locales: availableLocales, // All locales for versioning, current locale for building
  },

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          editUrl: ({ locale, version, versionDocsDirPath, docPath }) => {
            if (locale === 'zh') {
              // Chinese locale: i18n folder, versioned by current|version-<x>
              const versionDir = version === 'current' ? 'current' : `version-${version}`;
              return `https://github.com/GreptimeTeam/docs/edit/main/i18n/zh/docusaurus-plugin-content-docs/${versionDir}/${docPath}`;
            }
            // English locale: use Docusaurus-provided versionDocsDirPath
            return `https://github.com/GreptimeTeam/docs/edit/main/${versionDocsDirPath}/${docPath}`;
          },
          routeBasePath: '/',
          exclude: docsExcludePatterns,
          showLastUpdateTime: true,
          onlyIncludeVersions: isLinkCheck ? linkCheckVersions : undefined,
          lastVersion,
          versions: {
            current: {
              label: 'Nightly',
              path: 'nightly',
            }
          },
          remarkPlugins: [
            [variablePlaceholder, {}]
          ]
        },
        blog: {
          showReadingTime: true,
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          editUrl:
            'https://github.com/GreptimeTeam/blog/',
          routeBasePath: 'release-notes',
          blogSidebarCount: 'ALL',
          blogSidebarTitle: 'Release Notes'
        },
        theme: {
          customCss: [
            './src/css/greptime-tokens.css',
            './src/css/custom.css',
          ],
        },
        gtag: {
          // The second ID is the greptime.com main-site property.
          trackingID: ['G-BYNN8J57JZ', 'G-NZ5YFGCPMY'],
          anonymizeIP: false,
        },
        sitemap: {
          priority: 0.8,
          // Only index the version served at the root. Nightly, pre-release
          // and historical versions are noindex'd by
          // src/plugins/version-noindex.ts and must also be excluded from the
          // sitemap to avoid sending Google contradictory signals (sitemap
          // "please index" vs meta "noindex").
          createSitemapItems: async (params) => {
            const { defaultCreateSitemapItems, ...rest } = params;
            const items = await defaultCreateSitemapItems(rest);

            const excludedPrefixes = ['/nightly/', ...prefixedVersions.map(v => `/${v}/`)];
            const sitemapLocale = (locale === 'zh' ? 'zh' : 'en') as 'en' | 'zh';

            return items
              .filter((item) => {
                const pathname = new URL(item.url).pathname;
                return !excludedPrefixes.some(prefix => pathname.startsWith(prefix));
              })
              .map((item) => {
                // Attach git mtime as <lastmod> so Google gets a real
                // freshness signal. Release-notes and other non-doc URLs
                // that can't be mapped keep the default (no lastmod).
                const lastmod = resolveLastmod(item.url, sitemapLocale, lastVersion);
                return lastmod ? { ...item, lastmod } : item;
              });
          },
        },
      } satisfies Preset.Options,
    ],
  ],
  trailingSlash: true,
  markdown: {
    mermaid: true,
  },
  plugins: [
    'docusaurus-plugin-image-zoom',
    // Only load docusaurus-biel plugin if biel_project_id is defined
    ...(biel_project_id ? [['docusaurus-biel', bielMetaMap[locale]]] : []),
    [llmsTxtGenerator, {
      lastVersion,
      ignoreFiles: [
        ...docsExcludePatterns,
        '**/df-functions/*.md',
      ],
      includeOrder: [
        'index.md',
        'getting-started/**',
        'user-guide/**',
        'enterprise/**',
        'reference/**',
        'faq-and-others/**',
        'contributor-guide/**',
      ],
    }],
    [versionNoindex, { lastVersion }],
    // Serve the root version under /<lastVersion>/ too, so a URL written with
    // an explicit version number resolves instead of returning 404. Each alias
    // is a redirect page pointing back at the root path, which stays canonical.
    ['./src/plugins/client-redirects.ts', {
      createRedirects(existingPath: string) {
        const redirects: string[] = [];
        const alias = stableVersionAliasPath(existingPath, lastVersion, prefixedVersions);
        if (alias) {
          redirects.push(alias);
        }
        // The streaming executor was removed after v1.3; redirect its old Nightly URL to v1.3.
        const arrangementTarget =
          lastVersion === '1.3'
            ? '/contributor-guide/flownode/arrangement/'
            : '/1.3/contributor-guide/flownode/arrangement/';
        if (existingPath === arrangementTarget) {
          redirects.push('/nightly/contributor-guide/flownode/arrangement/');
        }
        // The vector type page became a section of the data types page in v1.4.
        const dataTypes = '/reference/sql/data-types/';
        const version = existingPath.match(/^\/(\d+\.\d+)\//)?.[1] ?? (existingPath.startsWith('/nightly/') ? undefined : lastVersion);
        const isBefore14 = version !== undefined && (version.startsWith('0.') || ['1.0', '1.1', '1.2', '1.3'].includes(version));
        if (existingPath.endsWith(dataTypes) && !isBefore14) {
          const vectorType = (p: string) => p.replace(dataTypes, '/user-guide/vectors/vector-type/');
          redirects.push(vectorType(existingPath));
          if (alias) {
            redirects.push(vectorType(alias));
          }
        }
        // The Flownode dataflow page was merged into the batching mode page in v1.4.
        const batchingMode = '/contributor-guide/flownode/batching_mode/';
        if (existingPath.endsWith(batchingMode) && !isBefore14) {
          const dataflow = (p: string) => p.replace(batchingMode, '/contributor-guide/flownode/dataflow/');
          redirects.push(dataflow(existingPath));
          if (alias) {
            redirects.push(dataflow(alias));
          }
        }
        // Standalone disaster recovery is a section of the overview; its former page was empty.
        const drOverview = '/disaster-recovery/overview/';
        if (existingPath.endsWith(`deployments-administration${drOverview}`) && !existingPath.includes('/enterprise/')) {
          const standalone = (p: string) => p.replace(drOverview, '/disaster-recovery/dr-solution-for-standalone/');
          redirects.push(standalone(existingPath));
          if (alias) {
            redirects.push(standalone(alias));
          }
        }
        // gtctl is no longer maintained; its page redirects to the Kubernetes deployment guide.
        const gtctlTarget = /\/user-guide\/deployments(-administration)?\/deploy-on-kubernetes\/overview\/$/;
        if (gtctlTarget.test(existingPath) && !existingPath.includes('/enterprise/')) {
          const gtctl = (p: string) => p.replace(gtctlTarget, '/reference/gtctl/');
          redirects.push(gtctl(existingPath));
          if (alias) {
            redirects.push(gtctl(alias));
          }
        }
        return redirects.length > 0 ? redirects : undefined;
      },
    }],
    robotsTxtGenerator,
    [faqSchema, { lastVersion }],
    stripNulBytes,
    function injectLocaleSwitchScript() {
      return {
        name: 'inject-locale-switch-script',
        injectHtmlTags() {
          return {
            headTags: [
              {
                tagName: 'script',
                attributes: { src: '/js/locale-switch.js' }
              }
            ]
          };
        }
      };
    }
  ],

  themes: ['@docusaurus/theme-mermaid'],
  themeConfig: {
    mermaid: {
      theme: {
        light: 'neutral',
        dark: 'dark',
      },
      options: {
        themeVariables: {
          primaryColor: '#e5d5f7',
          primaryTextColor: '#473460',
          primaryBorderColor: '#792af6',
          lineColor: '#792af6',
          secondaryColor: '#f9f8f7',
          tertiaryColor: '#ffffff',
          fontFamily: 'Geist, -apple-system, BlinkMacSystemFont, sans-serif',
        },
      },
    },
    // Replace with your project's social card
    metadata: metaMap[locale],
    navbar: {
      logo: {
        alt: 'Greptime logo',
        src: 'img/logo-text.svg',
      },
      items: [
        {
          to: hostMap[locale],
          position: 'left',
          label: 'Home',
        },
        {to: hostMap[locale] + '/blogs/', label: 'Blogs', position: 'left'},
        {
          type: 'docsVersionDropdown',
          position: 'right'
        },
        {
          type: 'dropdown',
          label: locale === 'en' ? 'English' : '中文',
          position: 'right',
          items: [
            {
              label: locale === 'en' ? 'English' : '中文',
              to: '#',
              className: 'dropdown__link',
            },
            {
              label: locale === 'en' ? '中文' : 'English',
              to: locale === 'en' ? 'https://docs.greptime.cn' : 'https://docs.greptime.com',
              className: 'dropdown__link locale-switch-link',
            },
          ],
        },
        {
          href: 'https://github.com/GreptimeTeam/docs/',
          label: 'GitHub',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      copyright: `©Copyright ${new Date().getFullYear()} Greptime Inc.`,
    },
    zoom: {
      selector: '.markdown :not(em) > img',
      background: {
        light: 'rgb(255, 255, 255)',
        dark: 'rgb(50, 50, 50)'
      },
    },
    prism: {
      theme: greptimePrismLightTheme,
      darkTheme: greptimePrismDarkTheme,
      additionalLanguages: ['java', 'toml'],
    },
    algolia: algoliaMap[locale]
  } satisfies Preset.ThemeConfig,
};

export default config;
