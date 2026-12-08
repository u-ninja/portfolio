// The facts every tailored CV is built from. The model may select, reorder and rephrase these; it may not add to them.

export type Cv = {
  title: string;
  summary: string;
  jobs: { role: string; company: string; when: string; note?: string; points: string[] }[];
  projects: { name: string; tagline?: string; link: string; stack: string; points: string[] }[];
  skills: { label: string; items: string }[];
};

export type Tailored = { cv: Cv; letter: string[]; gaps: string[] };

export const base: Cv = {
  title: 'Senior Software Engineer | Full Stack Developer | React, Next.js, Node.js, TypeScript',
  summary:
    'Senior Software Engineer with 4 years of experience building and shipping production web platforms with React, Next.js, TypeScript and Node.js. Leads a team of 3-5 engineers delivering SAP S/4HANA and WMS-integrated logistics systems on Azure. Built a config-driven ERP platform that launches a fully branded client product from a single JSON file in about 5 minutes, and launched Teeme, a multi-tenant SaaS product, as sole developer. Strong in REST API design, SQL performance, real-time systems, CI/CD and AI-assisted development.',
  jobs: [
    {
      role: 'Senior Software Engineer', company: 'Digitrell, Kochi, India', when: 'Jan 2026 - Present',
      note: 'Promoted from Software Engineer (Apr 2025 - Dec 2025) after 9 months',
      points: [
        'Lead a team of 3-5 engineers on enterprise client projects; introduced code review workflows and technical standards across the team.',
        'Architected a high-concurrency warehouse management platform integrated with SAP S/4HANA, with real-time Socket.IO dashboards for live warehouse operations.',
        'Integrated a second warehouse with SCALE WMS, building two-way sync of customers, carriers, buildings and appointments with per-facility access control.',
        'Increased data-entry throughput by 40% by rewriting nested legacy SQL queries and redesigning batch processing.',
        'Designed a transaction-safe ledger pipeline for automated cashflow posting with a complete audit trail, using Azure API Management and CI/CD.',
        'Delivered 230+ fixes and features across 7 Node.js/TypeScript, Next.js and Azure SQL services in three weeks using AI-assisted development, with about 90 production deployments on Azure Container Apps.',
        'Maintained production stability at about 29 releases per week through hotfix branches, revision-based deployments and deployment pipeline improvements.',
      ],
    },
    {
      role: 'Frontend Developer', company: 'FPLE Technologies, Bengaluru, India', when: 'Jan 2024 - Mar 2025',
      points: [
        'Improved Core Web Vitals and initial page load time by 30% by moving key pages to server-side rendering and static generation in Nuxt.js.',
        'Built a reusable Vue.js component library with centralized Pinia state management, speeding up feature delivery and keeping the UI consistent across products.',
      ],
    },
    {
      role: 'MERN Stack Developer', company: 'Scipy Technologies, Thiruvananthapuram, India', when: 'Jan 2023 - Jan 2024',
      points: [
        'Migrated legacy multi-page workflows to React single-page applications.',
        'Built modular REST APIs with Node.js, TypeScript and MongoDB.',
      ],
    },
  ],
  projects: [
    {
      name: 'Config-Driven ERP Platform', link: 'admin.ftrsteel.com',
      stack: 'React 19, TypeScript, TanStack, JWT, RBAC',
      points: [
        'Built one codebase that ships as separate, fully branded products from a single JSON configuration (modules, roles, workflows, theming); a new client instance goes live in about 5 minutes with no code changes.',
        "Powers a steel fabrication company's production ERP covering job orders, workforce management and inventory with role-based access control.",
      ],
    },
    {
      name: 'Teeme', tagline: 'SaaS Project Management Platform', link: 'teeme.org',
      stack: 'Next.js, TypeScript, Node.js, Express, Bun, PostgreSQL, Prisma, Claude API',
      points: [
        'Designed, built and launched as sole developer: sprints, live Kanban boards, time tracking and analytics on a multi-tenant Organization/Team/Project permission model with Zod-validated, JWT-protected APIs.',
        "Shipped an AI assistant that turns plain-language or voice commands into board actions, requests user approval and acts only within the user's role.",
      ],
    },
    {
      name: 'VMOS', tagline: 'Browser Desktop for Any VM', link: 'github.com/u-ninja/VMOS',
      stack: 'Go, WebSockets, PTY, Docker, PM2, systemd, vanilla JavaScript',
      points: [
        'Built and open-sourced a single static Go binary that turns a Linux VM into a browser desktop: window manager UI, real terminal over WebSockets, file manager and editor, and a live system monitor.',
        'Added Docker and PM2 management GUIs (run and pull wizards, logs, live stats) behind bcrypt auth, login rate limiting and same-origin checks; integration-tested and running on a production VM.',
      ],
    },
  ],
  skills: [
    { label: 'Languages', items: 'TypeScript, JavaScript (ES6+), SQL, HTML5, CSS3' },
    { label: 'Frontend', items: 'React, Next.js, Vue.js, Nuxt.js, TanStack Query, Pinia, Tailwind CSS, shadcn/ui, Server-Side Rendering (SSR), Core Web Vitals' },
    { label: 'Backend', items: 'Node.js, Express, Bun, REST APIs, Socket.IO (WebSockets), JWT Authentication, Role-Based Access Control (RBAC), Zod, Microservices' },
    { label: 'Databases', items: 'PostgreSQL, Azure SQL, MySQL, MongoDB, Prisma, TypeORM, Query Optimization' },
    { label: 'Cloud and DevOps', items: 'Microsoft Azure (Container Apps, API Management, Azure DevOps CI/CD), Docker, Vercel, Git, GitHub' },
    { label: 'Integrations and Practices', items: 'SAP S/4HANA, SCALE WMS, Multi-Tenant Architecture, Agile/Scrum, Code Review, AI-Assisted Development (Claude API, Cursor, LLM agents)' },
  ],
};

// Real projects that are not on the default résumé. The model may swap one in when the role calls for it.
export const extraProjects: Cv['projects'] = [
  {
    name: 'QluePrint', tagline: 'Local-first desktop workspace for databases', link: 'github.com/u-ninja/qlueprint',
    stack: 'Tauri / Rust / React / TypeScript / Monaco / sqlx',
    points: [
      'Desktop app that connects to PostgreSQL, MySQL, MariaDB, SQL Server and SQLite, with a schema-aware SQL editor and a fast virtualized results grid.',
      'Edits are staged, undoable and saved in one transaction; credentials live in the system keychain and every statement is recorded in a tamper-evident local audit log.',
    ],
  },
  {
    name: 'NinjaTrade', tagline: 'Personal paper-trading platform', link: 'private',
    stack: 'Python / FastAPI / pandas / React 19 / ECharts / systemd / Caddy / Cloudflare Access',
    points: [
      'A daily job fetches market prices, invests a monthly amount on paper using backtested rules and sends a Telegram summary.',
      'FastAPI and React app showing portfolio, backtests and live server health, on a hardened VM behind Cloudflare Access and Tailscale.',
    ],
  },
  {
    name: 'Blacksite', tagline: 'Tactical top-down shooter prototype', link: 'private',
    stack: 'Godot 4 / GDScript',
    points: [
      'Round-based game with ray-cast line of sight, layered collision physics and an enemy AI state machine.',
      'Gameplay rules covered by headless tests that exit with a failure when something breaks.',
    ],
  },
];
