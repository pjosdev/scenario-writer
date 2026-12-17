import type { ApiToken, CreatedApiToken } from "@workspace/shared/api-types";
import { Button } from "@workspace/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog";
import { Input } from "@workspace/ui/components/ui/input";
import { Label } from "@workspace/ui/components/ui/label";
import { useState, type FormEvent } from "react";

import { SettingsGroup, SettingsPage } from "./settings-layout.tsx";
import { useApiTokens, useCreateApiToken, useRevokeApiToken } from "./use-api-tokens.ts";

/**
 * Settings > Agent access: tokens that let Claude Code (or another agent) use your projects through MCP.
 * A new token is shown once, inside the command that connects Claude Code.
 */
export function AgentAccessSettingsPage() {
  const createApiToken = useCreateApiToken();
  const createdToken = createApiToken.data;

  return (
    <SettingsPage
      title="Agent access"
      description="Let Claude Code or another agent use your projects through MCP. A token sees only the projects you're in."
    >
      <SettingsGroup title="New token">
        <NewTokenForm
          isCreating={createApiToken.isPending}
          hasFailed={createApiToken.isError}
          onCreate={(name, canWrite) => createApiToken.mutate({ name, canWrite })}
        />
        <ConnectCommand createdToken={createdToken} onDone={() => createApiToken.reset()} />
      </SettingsGroup>
      <SettingsGroup title="Your tokens">
        <TokenList />
      </SettingsGroup>
    </SettingsPage>
  );
}

function NewTokenForm({
  isCreating,
  hasFailed,
  onCreate,
}: {
  isCreating: boolean;
  hasFailed: boolean;
  onCreate: (name: string, canWrite: boolean) => void;
}) {
  const [tokenName, setTokenName] = useState("Claude Code");
  const [canWrite, setCanWrite] = useState(false);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onCreate(tokenName.trim(), canWrite);
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="token-name">Name</Label>
        <Input
          id="token-name"
          maxLength={60}
          value={tokenName}
          onChange={(event) => setTokenName(event.target.value)}
        />
      </div>
      <Label className="font-normal">
        <input
          type="checkbox"
          checked={canWrite}
          onChange={(event) => setCanWrite(event.target.checked)}
        />
        Can write (create and edit projects, types and entries, delete entries, add images)
      </Label>
      <div>
        <Button type="submit" disabled={isCreating}>
          Create token
        </Button>
      </div>
      <ProblemMessage isShown={hasFailed} message="Couldn't create the token. Try again." />
    </form>
  );
}

/** The new token, inside the command that adds the server to Claude Code in every folder. */
function ConnectCommand({
  createdToken,
  onDone,
}: {
  createdToken: CreatedApiToken | undefined;
  onDone: () => void;
}) {
  if (!createdToken) {
    return null;
  }
  const command = `claude mcp add --transport http --scope user scenario-writer ${createdToken.mcpUrl} --header "Authorization: Bearer ${createdToken.token}"`;

  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4">
      <p className="text-sm text-foreground">
        Run this in your terminal, then start a new Claude Code session. Copy it now: the token
        won't be shown again.
      </p>
      <code className="rounded-lg bg-muted p-3 font-mono text-xs break-all select-all">
        {command}
      </code>
      <div className="flex gap-2">
        <CopyButton key={createdToken.id} text={command} />
        <Button variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy command");

  async function copyText() {
    try {
      await navigator.clipboard.writeText(text);
      setLabel("Copied");
    } catch {
      setLabel("Couldn't copy: select it instead");
    }
  }

  return (
    <Button variant="outline" onClick={() => void copyText()}>
      {label}
    </Button>
  );
}

function TokenList() {
  const apiTokensQuery = useApiTokens();
  const [tokenToRevoke, setTokenToRevoke] = useState<ApiToken | null>(null);

  if (apiTokensQuery.isError) {
    return <ProblemMessage isShown message="Couldn't load your tokens." />;
  }
  if (!apiTokensQuery.data) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (apiTokensQuery.data.length === 0) {
    return <p className="text-sm text-muted-foreground">No tokens yet.</p>;
  }

  return (
    <>
      <ul className="flex flex-col divide-y rounded-xl border px-4">
        {apiTokensQuery.data.map((apiToken) => (
          <TokenRow
            key={apiToken.id}
            apiToken={apiToken}
            onRevoke={() => setTokenToRevoke(apiToken)}
          />
        ))}
      </ul>
      <RevokeDialog tokenToRevoke={tokenToRevoke} onClose={() => setTokenToRevoke(null)} />
    </>
  );
}

function TokenRow({ apiToken, onRevoke }: { apiToken: ApiToken; onRevoke: () => void }) {
  let accessText = "Read only";
  if (apiToken.canWrite) {
    accessText = "Read and write";
  }
  let lastUsedText = "never used";
  if (apiToken.lastUsedAt) {
    lastUsedText = `last used ${new Date(apiToken.lastUsedAt).toLocaleDateString()}`;
  }

  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm text-foreground">{apiToken.name}</span>
        <span className="text-xs text-muted-foreground">
          {accessText}, {lastUsedText}
        </span>
      </div>
      <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={onRevoke}>
        Revoke
      </Button>
    </li>
  );
}

function RevokeDialog({
  tokenToRevoke,
  onClose,
}: {
  tokenToRevoke: ApiToken | null;
  onClose: () => void;
}) {
  const revokeApiToken = useRevokeApiToken();

  function closeAndReset() {
    revokeApiToken.reset();
    onClose();
  }

  function closeWhenDismissed(isNowOpen: boolean) {
    if (!isNowOpen) {
      closeAndReset();
    }
  }

  function revokeToken() {
    if (!tokenToRevoke) {
      return;
    }
    revokeApiToken.mutate(tokenToRevoke.id, { onSuccess: closeAndReset });
  }

  return (
    <Dialog open={tokenToRevoke !== null} onOpenChange={closeWhenDismissed}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Revoke “{tokenToRevoke?.name}”?</DialogTitle>
          <DialogDescription>Agents using this token will stop working.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={closeAndReset}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={revokeApiToken.isPending} onClick={revokeToken}>
            Revoke
          </Button>
        </DialogFooter>
        <ProblemMessage
          isShown={revokeApiToken.isError}
          message="Couldn't revoke the token. Try again."
        />
      </DialogContent>
    </Dialog>
  );
}

function ProblemMessage({ isShown, message }: { isShown: boolean; message: string }) {
  if (!isShown) {
    return null;
  }
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
