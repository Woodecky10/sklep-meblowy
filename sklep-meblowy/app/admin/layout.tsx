import type { Metadata } from "next";
import { requireAdmin } from "@/app/_lib/admin";
import { getNewOrderIssuesCount } from "@/app/_lib/order-issues-data";
import { getNewInquiriesCount } from "@/app/_lib/inquiries";
import { getOpenOrdersCount } from "@/app/_lib/orders";
import { getNewSampleOrdersCount } from "@/app/_lib/samples";
import { getUnreviewedReviewsCount } from "@/app/_lib/reviews-admin";
import AdminShell from "./AdminShell";
import { COMPANY } from "@/app/_lib/company";

export const metadata: Metadata = {
  // Wspólny wzór kart panelu: nazwa ekranu pierwsza (tylko ona mieści się
  // na wąskiej karcie), potem stały dopisek. Strony podają samą nazwę.
  title: {
    absolute: `Panel admina | ${COMPANY.brandName}`,
    template: `%s | Panel ${COMPANY.brandName}`,
  },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAdmin();
  // Niezależne liczniki — równolegle, żeby nie dokładać round-tripów
  // do każdej podstrony panelu.
  const [newIssues, newOrders, newSamples, newReviews, newInquiries] = await Promise.all([
    getNewOrderIssuesCount(),
    getOpenOrdersCount(),
    getNewSampleOrdersCount(),
    getUnreviewedReviewsCount(),
    getNewInquiriesCount(),
  ]);

  return (
    <AdminShell
      userEmail={user.email ?? null}
      newIssues={newIssues}
      newOrders={newOrders}
      newSamples={newSamples}
      newReviews={newReviews}
      newInquiries={newInquiries}
    >
      {children}
    </AdminShell>
  );
}
