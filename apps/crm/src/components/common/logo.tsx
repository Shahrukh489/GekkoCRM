import { cn } from '@/lib/utils';

/** GekkoAI gecko icon. Pass `alt=""` when the name is shown as text beside it. */
export function LogoIcon({ className, alt = 'GekkoAI' }: { className?: string; alt?: string }) {
  return <img src="/gekkoai-icon.png" alt={alt} className={cn('size-7 shrink-0 object-contain', className)} />;
}

/** Gecko icon with the product name as live text; icon only when collapsed. */
export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-1">
      <LogoIcon alt={collapsed ? 'GekkoAI CRM' : ''} />
      {!collapsed && <span className="font-semibold tracking-tight">GekkoAI <span className="text-muted-foreground">CRM</span></span>}
    </div>
  );
}
