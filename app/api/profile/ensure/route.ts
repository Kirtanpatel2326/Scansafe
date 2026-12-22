import { getRequestSupabaseClient, createAdminClient } from '@/lib/supabase-server'
import { enforceFreeTrialExpiry } from '@/lib/credits'
import { evaluateFreeTrial } from '@/lib/plans'
import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const { user, authError } = await getRequestSupabaseClient(request)
    
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const adminClient = createAdminClient()
    
    const { data: fullProfile } = await adminClient
      .from('profiles')
      .select('id, email, full_name, plan, plan_type, scan_credits, dietary_profile')
      .eq('id', user.id)
      .maybeSingle()

    if (!fullProfile) {
      const email = user.email || ''
      const fullName = user.user_metadata?.full_name || email.split('@')[0] || 'User'
      const initialTrial = evaluateFreeTrial('free', user.created_at)

      const { error: insertError } = await adminClient.from('profiles').insert({
        id: user.id,
        email: email,
        full_name: fullName,
        plan: 'free',
        scan_credits: initialTrial.expired ? 0 : 5
      })

      if (insertError) {
        console.error('Error inserting profile:', insertError)
        return NextResponse.json({ error: 'Failed to create profile' }, { status: 500 })
      }
      return NextResponse.json({
        success: true,
        freeTrialExpired: initialTrial.expired,
        daysRemaining: initialTrial.daysRemaining,
        profile: {
          id: user.id,
          email,
          full_name: fullName,
          plan: 'free',
          plan_type: 'free',
          scan_credits: initialTrial.expired ? 0 : 5,
          dietary_profile: null,
        }
      })
    }

    const trialStatus = await enforceFreeTrialExpiry(user.id, user.created_at)
    const { data: syncedProfile } = await adminClient
      .from('profiles')
      .select('id, email, full_name, plan, plan_type, scan_credits, dietary_profile')
      .eq('id', user.id)
      .maybeSingle()

    return NextResponse.json({
      success: true,
      freeTrialExpired: trialStatus.expired,
      daysRemaining: trialStatus.daysRemaining,
      profile: syncedProfile || fullProfile
    })
  } catch (err: any) {
    console.error('Profile ensure error:', err)
    return NextResponse.json({ error: 'Failed to synchronize user profile. Please try again later.' }, { status: 500 })
  }
}
