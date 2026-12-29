export interface SuggestedPrompt {
  id: string;
  category: string;
  title: string;
  description: string;
  prompt: string;
}

export const SUGGESTED_PROMPTS: SuggestedPrompt[] = [
  {
    id: 'executive-brief',
    category: 'Strategy',
    title: 'Draft an executive brief',
    description: 'Structure quarterly priorities, trade-offs, and key decisions in one crisp memo.',
    prompt:
      'Draft a concise one-page executive brief template for reviewing quarterly product priorities, including decision criteria, key risks, and recommended next steps.',
  },
  {
    id: 'architecture-review',
    category: 'Engineering',
    title: 'Review system architecture',
    description: 'Evaluate trade-offs, bottlenecks, and reliability improvements for a backend service.',
    prompt:
      'Compare SQLite (WAL mode) versus PostgreSQL for a single-team internal AI workspace handling up to 20 concurrent users. Summarize operational trade-offs and recommend when to migrate.',
  },
  {
    id: 'structured-plan',
    category: 'Planning',
    title: 'Build a 30-60-90 day plan',
    description: 'Create measurable milestones and deliverables for a new technical initiative.',
    prompt:
      'Outline a practical 30-60-90 day launch plan for rolling out an internal AI productivity assistant to a 25-person organization, covering evaluation, training, and adoption metrics.',
  },
  {
    id: 'code-refactor',
    category: 'Development',
    title: 'Design an API contract',
    description: 'Specify clean REST endpoints, validation rules, and predictable error states.',
    prompt:
      'Design a REST API contract for managing document collections with create, list, search, update, and delete endpoints, including consistent HTTP status codes and error payload examples.',
  },
];
