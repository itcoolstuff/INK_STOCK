import { useState } from 'react';
import { Printer, User } from 'lucide-react';

interface WelcomeScreenProps {
  organizationName: string;
  onEnter: () => void;
}

export function WelcomeScreen({ organizationName, onEnter }: WelcomeScreenProps) {
  const [entering, setEntering] = useState(false);

  const handleSelectProfile = () => {
    if (entering) return;
    setEntering(true);
    window.setTimeout(() => {
      onEnter();
    }, 220);
  };

  return (
    <div className="min-h-screen bg-[#0F2942] text-white flex flex-col pt-safe pb-safe select-none">
      {/* Top subtle wordmark */}
      <header className="px-6 pt-8 pb-4 flex items-center justify-center">
        <div className="inline-flex items-center gap-2.5 text-sky-100">
          <div className="w-8 h-8 rounded-lg bg-white/12 flex items-center justify-center">
            <Printer className="w-4 h-4 text-sky-200" />
          </div>
          <span className="text-sm font-semibold tracking-wide">INK_STOCK</span>
        </div>
      </header>

      {/* Main centered profile bubble */}
      <main
        className={`flex-1 flex flex-col items-center justify-center px-6 pb-12 transition-all duration-200 ease-out ${
          entering ? 'opacity-0 scale-95' : 'opacity-100 scale-100'
        }`}
      >
        <div className="text-center mb-10 animate-ink-welcome">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Welcome back
          </h1>
          <p className="mt-2 text-sm text-sky-200/85">
            Tap your workspace profile to open inventory
          </p>
        </div>

        <button
          type="button"
          onClick={handleSelectProfile}
          className={`group flex flex-col items-center focus:outline-none animate-ink-welcome ${
            entering ? 'scale-105' : 'active:scale-95'
          } transition-transform duration-150`}
          style={{ animationDelay: '60ms' }}
          aria-label="Enter IT-PHIFA workspace"
        >
          <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-white text-[#0F2942] shadow-[0_18px_40px_rgba(0,0,0,0.28)] ring-4 ring-white/15 group-hover:ring-sky-300/50 group-focus-visible:ring-sky-300 transition-all duration-200 flex items-center justify-center">
            <User className="w-14 h-14 sm:w-16 sm:h-16 stroke-[1.6] text-[#0F2942]" />
          </div>
          <span className="mt-5 text-lg font-semibold tracking-wide text-white">
            IT-PHIFA
          </span>
          <span className="mt-1 text-xs text-sky-200/75">
            {organizationName}
          </span>
        </button>

        <button
          type="button"
          onClick={handleSelectProfile}
          className="mt-10 min-h-[44px] px-7 rounded-full bg-white/12 hover:bg-white/20 text-sm font-medium text-white border border-white/20 transition-colors animate-ink-welcome"
          style={{ animationDelay: '120ms' }}
        >
          Open dashboard
        </button>
      </main>

      <footer className="px-6 pb-6 text-center">
        <p className="text-xs text-sky-200/55">
          Offline inventory · Stored locally on this device
        </p>
      </footer>
    </div>
  );
}
