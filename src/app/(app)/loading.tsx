export default function Loading() {
  return (
    <div className="space-y-4" aria-busy>
      <div className="skeleton h-8 w-64" />
      <div className="panel divide-y divide-line">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="flex items-center gap-4 px-4 py-4">
            <div className="skeleton h-5 w-16" />
            <div className="skeleton h-4 flex-1" />
            <div className="skeleton h-4 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}
