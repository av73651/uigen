# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

UIGen is an AI-powered React component generator with live preview. Users describe components in natural language, and Claude generates React code in a virtual file system with real-time preview rendering.

**Tech Stack:** Next.js 15 (App Router) • React 19 • TypeScript • Tailwind CSS v4 • Prisma (SQLite) • Vercel AI SDK • Anthropic Claude (Haiku 4.5)

## Development Commands

```bash
# Setup (first time only)
npm run setup              # Install deps, generate Prisma client, run migrations

# Development
npm run dev                # Start Next.js dev server with Turbopack on :3000
npm run dev:daemon         # Start dev server in background, logs to logs.txt

# Database
npx prisma generate        # Generate Prisma client (after schema changes)
npx prisma migrate dev     # Create and run new migration
npm run db:reset           # Reset database (warning: destroys data)
npx prisma studio          # Open database GUI

# Testing
npm test                   # Run all tests with Vitest
npm test -- --run          # Run tests once without watch mode
npm test -- path/to/test   # Run specific test file
npx playwright test        # Run E2E tests
npx playwright test --ui   # Run E2E tests with UI mode
npx playwright test --headed # Run E2E tests with visible browser

# Build & Production
npm run build              # Production build
npm start                  # Start production server
npm run lint               # Run ESLint
```

### Environment Variables

Create a `.env` file (optional):
```bash
ANTHROPIC_API_KEY=your-api-key-here  # Optional - without it, mock provider generates static code
```

### Node.js Compatibility Note

All Next.js commands require the `NODE_OPTIONS='--require ./node-compat.cjs'` prefix (already configured in package.json). The `node-compat.cjs` file removes Node 25+ Web Storage globals that break SSR.

## Architecture

### 1. Virtual File System (VFS)

**Location:** `src/lib/file-system.ts`

The core of UIGen is an in-memory virtual file system (`VirtualFileSystem` class) that stores generated React components without writing to disk.

- **Tree structure:** Uses `Map<string, FileNode>` with parent-child relationships
- **Operations:** create, read, update, delete, rename files/directories
- **Serialization:** Can serialize to/from JSON for database persistence
- **Path normalization:** Handles leading slashes, multiple slashes, etc.

**Context:** `src/lib/contexts/file-system-context.tsx` - React context providing VFS access to components

### 2. AI Agent Tools

**Location:** `src/lib/tools/`

Claude generates code by using two tools exposed via Vercel AI SDK:

- **`str_replace_editor`** (`src/lib/tools/str-replace.ts`):
  - `create` - Create new files with content
  - `str_replace` - Replace text in existing files
  - `insert` - Insert text at specific line numbers
  - `view` - View file contents with line numbers (optional range)
  - `undo_edit` - Not supported (returns error message)

- **`file_manager`** (`src/lib/tools/file-manager.ts`):
  - `rename` - Rename/move files (creates parent directories automatically)
  - `delete` - Delete files/directories recursively

These tools operate on the VFS, not the real file system. Tool calls trigger React context updates via `handleToolCall` in `FileSystemContext`.

### 3. Live Preview System

**Components:**
- `src/components/preview/PreviewFrame.tsx` - Sandboxed iframe preview
- `src/lib/transform/jsx-transformer.ts` - Babel transformation

**Flow:**
1. VFS files are transformed using Babel (JSX/TSX → ES modules)
2. Transformed code converted to blob URLs
3. Import map created mapping virtual paths to blob URLs
4. HTML document with import map injected into sandboxed iframe
5. Entry point (App.jsx/index.jsx) loaded as ES module

**Key details:**
- Uses ES module import maps (browser native)
- Babel standalone runs in browser for JSX transformation
- CSS imports are extracted and injected as `<style>` tags
- React/React-DOM loaded from CDN (esm.sh)
- Sandbox: `allow-scripts allow-same-origin allow-forms`

### 4. Chat & AI Integration

**Location:** `src/app/api/chat/route.ts`

**Flow:**
1. Client sends messages + serialized VFS to `/api/chat`
2. System prompt (`src/lib/prompts/generation.tsx`) instructs Claude to use tools
3. `streamText` from Vercel AI SDK handles streaming + tool execution
4. Tool calls update VFS on server side
5. `onFinish` saves messages + VFS state to database (if authenticated)
6. Client receives tool calls and applies them via `FileSystemContext.handleToolCall`

**Context:** `src/lib/contexts/chat-context.tsx` - Wraps Vercel AI SDK's `useChat` hook

**Model:** Uses Claude Haiku 4.5 (`claude-haiku-4-5`) for fast component generation

**Mock Mode:** Without `ANTHROPIC_API_KEY` in `.env`, `MockLanguageModel` (in `src/lib/provider.ts`) generates static Counter/Form/Card components with simulated streaming responses

### 5. Authentication & Projects

**Auth:** Cookie-based JWT sessions (see `src/lib/auth.ts`)
- `verifySession()` - Validates JWT from cookies
- `createSession()` - Creates JWT on login/signup
- Middleware (`src/middleware.ts`) protects routes

**Database:** SQLite via Prisma (`prisma/schema.prisma`)

Schema structure:
```prisma
User {
  id        String   (cuid primary key)
  email     String   (unique)
  password  String   (bcrypt hashed)
  createdAt DateTime
  updatedAt DateTime
  projects  Project[] (one-to-many relation)
}

Project {
  id        String   (cuid primary key)
  name      String
  userId    String?  (optional - supports anonymous projects)
  messages  String   (JSON array of AI SDK Message objects)
  data      String   (JSON serialized VirtualFileSystem)
  createdAt DateTime
  updatedAt DateTime
  user      User?    (relation with onDelete: Cascade)
}
```

**Field details:**
- `messages`: Stringified array from Vercel AI SDK (role, content, tool calls)
- `data`: Stringified result of `VirtualFileSystem.serialize()` - Record<string, FileNode>
- `userId`: Null for anonymous projects, populated when user saves work

**Anonymous users:**
- Can use app without signup
- Work stored in localStorage via `src/lib/anon-work-tracker.ts`
- Prompted to save on exit if they have unsaved work
- When they sign up, can migrate localStorage data to database

### 6. Code Editor

**Location:** `src/components/editor/`

- **CodeEditor.tsx** - Monaco Editor integration (read-only by default)
- **FileTree.tsx** - Tree view of VFS with expand/collapse

Files can be selected in tree view to display in editor. Monaco provides syntax highlighting and TypeScript intellisense.

### 7. Data Persistence Flow

**New anonymous session:**
1. User visits `/` → `VirtualFileSystem` created empty in memory
2. Chat with AI → tool calls modify VFS
3. On navigation away → localStorage saves messages + VFS via `anon-work-tracker.ts`

**Authenticated user with project:**
1. User visits `/[projectId]` → loads `Project` from database
2. `initialData` prop passed to `FileSystemProvider` → VFS hydrated via `deserializeFromNodes()`
3. `initialMessages` prop passed to `ChatProvider` → chat history restored
4. Chat with AI → tool calls modify VFS
5. On `onFinish` in `/api/chat/route.ts` → saves messages + VFS back to database

**Converting anonymous → authenticated:**
1. User signs up/logs in → `anon-work-tracker` retrieves localStorage data
2. Server action creates new `Project` with userId, populates messages/data
3. localStorage cleared, user redirected to `/[projectId]`

**Server Actions** (`src/actions/`):
- `createProject()` - Create new project with messages/VFS data
- `getProject(id)` - Fetch single project with auth check
- `getProjects()` - List all user's projects

## Key Files & Locations

```
src/
├── app/
│   ├── api/chat/route.ts          # AI streaming endpoint
│   ├── page.tsx                   # Home page (anonymous users)
│   ├── [projectId]/page.tsx       # Project page (authenticated)
│   └── main-content.tsx           # Main UI layout
├── components/
│   ├── chat/                      # Chat UI components
│   ├── editor/                    # Code editor + file tree
│   ├── preview/                   # Preview iframe
│   └── auth/                      # Auth dialogs
├── lib/
│   ├── file-system.ts             # VirtualFileSystem class
│   ├── contexts/                  # React contexts (chat, filesystem)
│   ├── tools/                     # AI agent tools
│   ├── transform/                 # JSX → ES module transformation
│   ├── prompts/                   # System prompts for AI
│   ├── auth.ts                    # JWT session management
│   └── prisma.ts                  # Prisma client
├── actions/                       # Server actions for projects
└── hooks/                         # Custom React hooks

prisma/
└── schema.prisma                  # Database schema
```

## Testing

### Unit Tests (Vitest + React Testing Library)

**Test files:** `**/__tests__/*.test.tsx` or `**/__tests__/*.test.ts`

**Key test suites:**
- `src/lib/__tests__/file-system.test.ts` - VFS operations
- `src/lib/contexts/__tests__/` - React context behavior
- `src/lib/transform/__tests__/jsx-transformer.test.ts` - Babel transformation
- `src/components/chat/__tests__/` - Chat UI components
- `src/components/editor/__tests__/` - File tree component

### E2E Tests (Playwright)

**Test files:** `e2e/**/*.spec.ts`

Playwright is configured in `playwright.config.ts` with:
- Chromium browser (headless by default)
- Auto-starts dev server on http://localhost:3000
- Screenshots saved to `e2e/screenshots/`

**MCP Server:** Playwright MCP server is available via `.mcp.json` for browser automation tasks.

## Common Patterns

### Adding a new file operation

1. Add method to `VirtualFileSystem` class in `src/lib/file-system.ts`
2. Add wrapper in `FileSystemContext` (`src/lib/contexts/file-system-context.tsx`)
3. If AI should access it, add to tool in `src/lib/tools/`
4. Update tool description so AI knows when to use it

### Modifying AI behavior

Edit system prompt in `src/lib/prompts/generation.tsx`. 

**Key generation rules:**
- All projects must have `/App.jsx` as root entry point (default export)
- Use Tailwind CSS classes, not inline styles
- Import non-library files with `@/` alias (e.g., `@/components/Calculator`)
- No HTML files needed (App.jsx is the entrypoint)
- Virtual FS root is `/` (no traditional folders like /usr)

**Component quality standards in prompt:**
- Modern React patterns (hooks, functional components, proper composition)
- Tailwind CSS best practices (semantic spacing, responsive design, transitions)
- Accessibility (semantic HTML, ARIA labels, keyboard navigation)
- Interactive states (hover, focus, active, disabled, loading)
- Visual design excellence (hierarchy, whitespace, shadows, color contrast)
- Example patterns for common components (buttons, cards, forms)

Use prompt caching (`cacheControl: { type: "ephemeral" }`) to reduce costs.

### Adding dependencies to preview

Preview uses CDN imports (esm.sh). To add a library:
1. Update import map in `src/lib/transform/jsx-transformer.ts` (`createImportMap`)
2. Map library name to CDN URL

### Database schema changes

1. Edit `prisma/schema.prisma`
2. Run `npx prisma migrate dev --name description`
3. Run `npx prisma generate` to update client types

### Working with database

**Prisma client:** Import from `src/lib/prisma.ts` (handles singleton pattern)

```typescript
import { prisma } from '@/lib/prisma';

// Query projects for authenticated user
const projects = await prisma.project.findMany({
  where: { userId: session.userId },
  orderBy: { updatedAt: 'desc' }
});

// Load project with VFS data
const project = await prisma.project.findUnique({
  where: { id: projectId, userId: session.userId }
});
const messages = JSON.parse(project.messages);
const vfsData = JSON.parse(project.data);

// Save project updates
await prisma.project.update({
  where: { id: projectId, userId: session.userId },
  data: {
    messages: JSON.stringify(updatedMessages),
    data: JSON.stringify(fileSystem.serialize())
  }
});
```

**Important:** Always parse `messages` and `data` JSON fields when reading, stringify when writing.
