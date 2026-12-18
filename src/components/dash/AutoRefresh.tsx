"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { syncNow } from "@/app/dashboard/actions";

const PERIOD = 5 * 60;

export default function AutoRefresh() {
  const router = useRouter();
  const [on, setOn] = useState(true);
  const [left, setLeft] = useState(PERIOD);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (localStorage.getItem("pv_autorefresh") === "off") setOn(false);
  }, []);

  useEffect(() => {
    if (!on) return;
    setLeft(PERIOD);
    const id = setInterval(() => {
      setLeft((l) => {
        if (l <= 1) {
          router.refresh();
          return PERIOD;
        }
        return l - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [on, router]);

  const toggle = () => {
    const next = !on;
    setOn(next);
    localStorage.setItem("pv_autorefresh", next ? "on" : "off");
  };

  return (
    <div className="flex items-center gap-2 text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={toggle}
        className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-ink-2 hover:bg-mist"
      >
        <span className={`relative inline-block h-4 w-7 rounded-full transition ${on ? "bg-brand" : "bg-line-2"}`}>
          <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${on ? "left-3.5" : "left-0.5"}`} />
        </span>
        <span className="tabular-nums">Auto-refresh {on ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "off"}</span>
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await syncNow();
            router.refresh();
          })
        }
        className="rounded-lg border border-brand bg-surface px-3 py-1.5 font-medium text-brand hover:bg-mist disabled:opacity-60"
      >
        {pending ? "Syncing…" : "Sync now"}
      </button>
    </div>
  );
}
