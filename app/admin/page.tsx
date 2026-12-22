import { createClient, createAdminClient } from '@/lib/supabase-server'
import { isAuthorizedAdminUser } from '@/lib/admin-auth'
import { redirect } from 'next/navigation'
import AdminDashboardClient from '@/components/AdminDashboardClient'

export const dynamic = 'force-dynamic'

export default async function AdminDashboard() {
  // 1. Authenticate caller via standard session client (ANON key) first
  const sessionClient = await createClient()
  const { data: { user } } = await sessionClient.auth.getUser()
  if (!user) {
    redirect('/auth')
  }

  // 2. Enforce strict server-side admin check BEFORE querying any privileged table
  const isAdmin = await isAuthorizedAdminUser(user)
  if (!isAdmin) {
    return (
      <AdminDashboardClient
        initialUsers={[]}
        initialScans={[]}
        initialPageViews={[]}
        initialPendingPayments={[]}
        initialBlacklist={[]}
        isAdmin={false}
      />
    )
  }

  // 3. Only load service-role telemetry & user records for verified administrators
  const supabase = createAdminClient()

  const { data: usersList } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false })

  const { data: scansList } = await supabase
    .from('scans')
    .select('id, user_id, product_name, health_score, safety_level, created_at, profiles(email)')
    .order('created_at', { ascending: false })

  const { data: pageViewsList } = await supabase
    .from('page_views')
    .select('*')
    .order('created_at', { ascending: false })

  const { data: pendingPaymentsList } = await supabase
    .from('pending_payments')
    .select('*, profiles(email)')
    .order('created_at', { ascending: false })

  const { data: blacklistList } = await supabase
    .from('blacklist')
    .select('*')

  return (
    <AdminDashboardClient
      initialUsers={usersList || []}
      initialScans={scansList || []}
      initialPageViews={pageViewsList || []}
      initialPendingPayments={pendingPaymentsList || []}
      initialBlacklist={blacklistList || []}
      isAdmin={true}
    />
  )
}
