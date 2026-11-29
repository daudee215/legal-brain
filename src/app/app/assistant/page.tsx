'use client';

import { RoleGate } from '../../../components/shell/RoleGate';
import { EmptyState, PageHeader } from '../../../components/ui';

/** Not built yet: say so plainly instead of showing made-up answers. */
export default function AssistantPage() {
  return (
    <RoleGate action="assistant">
      <PageHeader title="AI Legal Assistant" />
      <EmptyState title="The AI assistant is coming soon" body="It is not available yet. Until then, search Case Law and Laws & Statutes for authorities." />
    </RoleGate>
  );
}
