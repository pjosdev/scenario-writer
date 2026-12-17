import { Button } from "@workspace/ui/components/ui/button";
import { Input } from "@workspace/ui/components/ui/input";
import { Label } from "@workspace/ui/components/ui/label";
import { useState, type FormEvent } from "react";

import { usePlatform } from "../app/app-providers.tsx";
import { useSignIn } from "./use-current-user.ts";

/** Email and password. The autocomplete hints let password managers (phones included) fill and save it. */
export function SignInPage() {
  const signIn = useSignIn();
  const [register, setRegister] = useState(false);
  const platform = usePlatform();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    signIn.mutate({ email, password, register });
  }

  const errorMessage = signInErrorMessage(signIn);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-sidebar p-4">
      <WindowDragStrip />
      <form
        className="flex w-full max-w-sm flex-col gap-6 rounded-xl border bg-background p-6 shadow-sm"
        onSubmit={handleSubmit}
      >
        <h1 className="text-2xl font-medium text-foreground">Scenario Writer</h1>
        <p className="text-sm text-muted-foreground">
          Write linked stories and connect your own MCP agent.{" "}
          {register &&
            "Use your email address and a password of at least 12 characters. Save your password, as there’s no password reset."}
        </p>
        <EmailField register={register} email={email} onEmailChange={setEmail} />
        <PasswordField register={register} password={password} onPasswordChange={setPassword} />
        <SignInError errorMessage={errorMessage} />
        <Button type="submit" size="lg" disabled={signIn.isPending}>
          {register ? "Create account" : "Sign in"}
        </Button>
        {platform.kind === "web" && (
          <Button
            type="button"
            variant="outline"
            disabled={signIn.isPending}
            onClick={() => {
              signIn.reset();
              setRegister(!register);
            }}
          >
            {register ? "Back to sign in" : "Create account"}
          </Button>
        )}
      </form>
    </div>
  );
}

/** Desktop: the window has no title bar, so you drag it by the top of the screen. */
function WindowDragStrip() {
  const platform = usePlatform();
  if (platform.kind !== "desktop") {
    return null;
  }
  return <div aria-hidden className="fixed inset-x-0 top-0 h-10 app-region-drag" />;
}

/** What went wrong with the last attempt, if anything. */
function signInErrorMessage(signIn: ReturnType<typeof useSignIn>) {
  if (signIn.isError) {
    return "Can't reach the server.";
  }
  const signInResult = signIn.data;
  if (signInResult && !signInResult.isSignedIn) {
    return signInResult.errorMessage;
  }
  return null;
}

function EmailField({
  register,
  email,
  onEmailChange,
}: {
  register: boolean;
  email: string;
  onEmailChange: (email: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="sign-in-email">{register ? "Email address" : "Email or username"}</Label>
      <Input
        id="sign-in-email"
        type={register ? "email" : "text"}
        autoCapitalize="none"
        autoComplete={register ? "email" : "username"}
        inputMode={register ? "email" : "text"}
        required
        autoFocus
        value={email}
        onChange={(event) => onEmailChange(event.target.value)}
      />
    </div>
  );
}

function PasswordField({
  register,
  password,
  onPasswordChange,
}: {
  register: boolean;
  password: string;
  onPasswordChange: (password: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="sign-in-password">Password</Label>
      <Input
        id="sign-in-password"
        type="password"
        minLength={register ? 12 : undefined}
        maxLength={register ? 256 : undefined}
        autoComplete={register ? "new-password" : "current-password"}
        required
        value={password}
        onChange={(event) => onPasswordChange(event.target.value)}
      />
    </div>
  );
}

function SignInError({ errorMessage }: { errorMessage: string | null }) {
  if (!errorMessage) {
    return null;
  }
  return (
    <p className="text-sm text-destructive" role="alert">
      {errorMessage}
    </p>
  );
}
