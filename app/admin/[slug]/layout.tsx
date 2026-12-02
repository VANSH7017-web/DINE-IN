import { Sidebar } from "@/components/admin/Sidebar";

export default function AdminLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: { slug: string };
}) {
  return (
    <div className="md:flex bg-paper min-h-dvh">
      <Sidebar slug={params.slug} />
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}
