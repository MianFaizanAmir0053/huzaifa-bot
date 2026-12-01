import { ExternalLink, LogOut } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav } from "./_components/admin-nav";
import { requireAdmin } from "@/auth/admin";
import { countNeedingHuman } from "@/conversations/admin-queries";
import { countNewOrders } from "@/orders/admin-queries";
import { signOut } from "../login/actions";
import "./admin.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const admin = await requireAdmin();
  const [waiting, newOrders] = await Promise.all([countNeedingHuman().catch(() => 0), countNewOrders().catch(() => 0)]);

  return (
    <div className="admin-shell">
      <header className="admin-side">
        <div className="admin-brand">
          <Link href="/admin"><span className="brand-mark" aria-hidden="true">H</span>Huzaifa Commerce Desk</Link>
        </div>
        <AdminNav waiting={waiting} newOrders={newOrders} />
        <div className="admin-user">
          <Link href="/" target="_blank"><ExternalLink size={15} aria-hidden="true" /> View store</Link>
          <form action={signOut}>
            <button type="submit"><LogOut size={15} aria-hidden="true" /> Sign out</button>
          </form>
          <span title={admin.email}>{admin.email}</span>
        </div>
      </header>
      <div className="admin-body">{children}</div>
    </div>
  );
}
