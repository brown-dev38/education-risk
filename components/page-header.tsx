export default function PageHeader({
  title,
  description,
  extra,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="m-0 text-xl font-semibold text-green-dark">{title}</h2>
        {description && <p className="m-0 mt-1 text-sm text-ink-muted">{description}</p>}
      </div>
      {extra}
    </div>
  );
}
