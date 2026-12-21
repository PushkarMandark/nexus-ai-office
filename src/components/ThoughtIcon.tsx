import {
  BookOpen,
  Brain,
  Check,
  ListTodo,
  MessageSquare,
  PencilLine,
  Search,
  Terminal,
  TriangleAlert,
} from 'lucide-react';
import type { ThoughtKind } from '../types';

export function ThoughtIcon({ kind, size = 13 }: { kind?: ThoughtKind | string; size?: number }) {
  const props = { size, strokeWidth: 2.4 };
  switch (kind) {
    case 'done':
      return <Check {...props} />;
    case 'error':
      return <TriangleAlert {...props} />;
    case 'run':
      return <Terminal {...props} />;
    case 'write':
      return <PencilLine {...props} />;
    case 'read':
      return <BookOpen {...props} />;
    case 'search':
      return <Search {...props} />;
    case 'plan':
      return <ListTodo {...props} />;
    case 'note':
      return <MessageSquare {...props} />;
    default:
      return <Brain {...props} />;
  }
}
