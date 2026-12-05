'use client';

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="p-6 max-w-md mx-auto space-y-4">
      <h2 className="text-xl font-bold">Something went wrong</h2>
      <p className="text-zinc-400 text-sm">{error.message}</p>
      <button className="rounded-lg bg-zinc-800 px-4 py-2" onClick={reset}>Try again</button>
    </main>
  );
}
