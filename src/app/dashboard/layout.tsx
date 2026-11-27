import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import DashboardSidebar from "@/components/dashboard-sidebar";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login");
  }

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900 overflow-hidden font-sans antialiased">
      <DashboardSidebar
        userName={session.user?.name}
        userEmail={session.user?.email}
        userFirm={(session.user as { firmName?: string })?.firmName}
      />
      <main className="flex-1 flex flex-col h-screen overflow-y-auto bg-slate-50">
        {children}
      </main>
    </div>
  );
}
