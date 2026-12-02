import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/auth/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Feedback, Loading } from "@/components/feedback";
import { ApiError, errorMessage } from "@/lib/api";
import { environmentName } from "@/components/layout";

export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  if (!auth.ready)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loading label="正在確認登入狀態" />
      </div>
    );
  if (auth.user) return <Navigate to="/dashboard" replace />;
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-[#16233d] p-14 text-white lg:flex lg:flex-col xl:p-20">
        <div className="relative z-10 w-fit rounded-xl bg-white px-6 py-4">
          <img
            src="/brand/logo.png"
            width="200"
            height="69"
            alt="地平線 HORIZON"
            className="h-auto w-[200px]"
          />
        </div>
        <div className="relative z-10 my-auto py-20">
          <p className="mb-7 text-sm font-medium tracking-[0.25em] text-blue-200">
            WATERDROP ADMIN
          </p>
          <h1 className="text-[44px] font-semibold leading-[1.45] tracking-wide xl:text-[50px]">
            讓每一次同意，
            <br />
            都有清楚的紀錄。
          </h1>
          <p className="mt-7 max-w-sm text-base leading-8 text-slate-300">
            從版本上傳到正式發布，
            <br />
            讓平台管理更有條理。
          </p>
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 700 450"
          className="pointer-events-none absolute -bottom-10 -right-40 w-[780px] opacity-20"
          fill="none"
        >
          <path
            d="M-50 410C120 90 340 520 740 35"
            stroke="#3c91fc"
            strokeWidth="2"
          />
          <path d="M-50 450C160 120 390 560 770 70" stroke="#3c91fc" />
          <path d="M-10 460C180 180 430 570 810 110" stroke="#3c91fc" />
          <circle
            cx="470"
            cy="245"
            r="105"
            stroke="#7495be"
            strokeDasharray="3 9"
          />
        </svg>
        <p className="relative z-10 flex items-center gap-2.5 text-sm text-slate-300">
          <ShieldCheck className="size-4" />
          平台管理員專用入口
        </p>
      </section>
      <section className="flex min-h-dvh flex-col px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between">
          <img
            src="/brand/logo.png"
            width="150"
            height="51"
            alt="地平線 HORIZON"
            className="w-[150px] lg:invisible"
          />
          <span className="rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-500">
            {environmentName}
          </span>
        </div>
        <div className="mx-auto my-auto w-full max-w-[390px] py-14">
          <div className="mb-7 grid size-12 place-items-center rounded-xl border border-slate-200 bg-slate-50">
            <LockKeyhole className="size-5 text-slate-600" />
          </div>
          <h2 className="text-[30px] font-semibold tracking-tight text-slate-900">
            管理員登入
          </h2>
          <p className="mb-9 mt-3 text-sm leading-6 text-slate-500">
            歡迎回來，請登入水滴平台管理後台。
          </p>
          <form
            className="space-y-6"
            onSubmit={async (event) => {
              event.preventDefault();
              setError("");
              setPending(true);
              try {
                await auth.login(email.trim(), password);
                navigate("/dashboard", { replace: true });
              } catch (failure) {
                setError(
                  failure instanceof ApiError && failure.status === 404
                    ? "登入失敗，請確認帳號與密碼。"
                    : errorMessage(failure),
                );
              } finally {
                setPending(false);
              }
            }}
          >
            {error && <Feedback error message={error} />}
            <div className="space-y-2.5">
              <Label htmlFor="email">電子郵件</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                placeholder="請輸入管理員電子郵件"
                required
                maxLength={320}
                className="h-12 bg-white px-3.5 text-base"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={pending}
              />
            </div>
            <div className="space-y-2.5">
              <Label htmlFor="password">密碼</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="請輸入密碼"
                  required
                  className="h-12 bg-white px-3.5 pr-12 text-base"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={pending}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "隱藏密碼" : "顯示密碼"}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 px-4 text-slate-400 hover:text-slate-700"
                  disabled={pending}
                >
                  {showPassword ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </div>
            </div>
            <Button
              type="submit"
              className="mt-2 h-12 w-full text-sm font-medium"
              disabled={pending}
            >
              {pending && <LoaderCircle className="animate-spin" />}
              {pending ? "登入中…" : "登入後台"}
            </Button>
          </form>
          <div className="mt-7 flex items-start gap-2.5 rounded-lg bg-slate-50 p-3.5 text-sm leading-6 text-slate-500">
            <ShieldCheck className="mt-1 size-4 shrink-0" />
            <p>此入口僅限平台管理員使用，賣家與員工帳號無法登入。</p>
          </div>
        </div>
        <p className="text-center text-xs tracking-wide text-slate-400">
          水滴平台管理後台
        </p>
      </section>
    </div>
  );
}
