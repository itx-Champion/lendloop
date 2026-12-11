import type { Metadata } from "next";
import { AdminConsole } from "@/components/app/admin-console";

export const metadata: Metadata = { title: "Admin" };

export default function AdminPage() {
  return <AdminConsole />;
}
