import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import * as AppleAuthentication from 'expo-apple-authentication';
import { ArrowLeft, CheckCircle2, Mail, ShieldCheck, User as UserIcon, X } from 'lucide-react-native';
import { useMobileStore } from '../lib/store';
import { mobileSupabase, isSupabaseConfigured } from '../lib/supabase';
import { SUPPORTED_ALLERGIES, SUPPORTED_DIET_PREFS } from '../lib/contracts';
import { ShieldMark } from './ShieldMark';

WebBrowser.maybeCompleteAuthSession();

type AuthStep =
  | 'welcome'
  | 'signin'
  | 'signup'
  | 'forgot'
  | 'verify'
  | 'reset'
  | 'onboarding';

export function AuthModal() {
  const {
    theme,
    authModalVisible,
    closeAuthModal,
    authInitialStep,
    userAllergies,
    userDietPrefs,
    fullName: existingName,
    updateUserDietaryProfile,
    userEmail,
  } = useMobileStore();

  const [step, setStep] = useState<AuthStep>('welcome');
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [allergies, setAllergies] = useState<string[]>([]);
  const [dietPrefs, setDietPrefs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [appleSupported, setAppleSupported] = useState(false);

  useEffect(() => {
    if (authModalVisible) {
      setStep(authInitialStep === 'onboarding' ? 'onboarding' : 'welcome');
      setNameInput(existingName || '');
      setAllergies(userAllergies);
      setDietPrefs(userDietPrefs);
      setErrorMsg(null);
      setInfoMsg(null);
    }
  }, [authModalVisible, authInitialStep, existingName, userAllergies, userDietPrefs]);

  useEffect(() => {
    if (Platform.OS === 'ios') {
      AppleAuthentication.isAvailableAsync().then(setAppleSupported).catch(() => {});
    }
  }, []);

  if (!authModalVisible) return null;

  const handleEmailSignIn = async () => {
    if (!mobileSupabase) {
      setErrorMsg('Supabase authentication is not configured in .env.');
      return;
    }
    if (!emailInput.trim() || !passwordInput) {
      setErrorMsg('Enter your email and password.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const { error } = await mobileSupabase.auth.signInWithPassword({
      email: emailInput.trim(),
      password: passwordInput,
    });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    closeAuthModal();
  };

  const handleCreateAccount = async () => {
    if (!mobileSupabase) {
      setErrorMsg('Supabase authentication is not configured in .env.');
      return;
    }
    if (!nameInput.trim() || !emailInput.trim() || passwordInput.length < 6) {
      setErrorMsg('Provide full name, valid email, and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const redirectUrl = Linking.createURL('/auth/callback');
    const { data, error } = await mobileSupabase.auth.signUp({
      email: emailInput.trim(),
      password: passwordInput,
      options: {
        emailRedirectTo: redirectUrl,
        data: { full_name: nameInput.trim() },
      },
    });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    if (data.session) {
      setStep('onboarding');
    } else {
      setStep('verify');
      setInfoMsg(`Verification link sent to ${emailInput.trim()}. Check your inbox to confirm.`);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!mobileSupabase) {
      setErrorMsg('Supabase authentication is not configured in .env.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const redirectTo = Linking.createURL('/auth/callback');
      const { data, error } = await mobileSupabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error || !data?.url) {
        setErrorMsg(error?.message || 'Unable to launch Google Sign-In.');
        setBusy(false);
        return;
      }
      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (res.type === 'success' && res.url) {
        const parsed = Linking.parse(res.url);
        const code = parsed.queryParams?.code;
        if (typeof code === 'string') {
          await mobileSupabase.auth.exchangeCodeForSession(code);
          closeAuthModal();
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google authentication cancelled.');
    } finally {
      setBusy(false);
    }
  };

  const handleAppleSignIn = async () => {
    if (!mobileSupabase) {
      setErrorMsg('Supabase authentication is not configured in .env.');
      return;
    }
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) {
        setErrorMsg('Apple identity token unavailable.');
        return;
      }
      setBusy(true);
      const { error } = await mobileSupabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
      });
      setBusy(false);
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      closeAuthModal();
    } catch (err: unknown) {
      setBusy(false);
      const e = err as { code?: string; message?: string };
      if (e?.code !== 'ERR_REQUEST_CANCELED') {
        setErrorMsg(e?.message || 'Sign in with Apple failed.');
      }
    }
  };

  const handleForgotPassword = async () => {
    if (!mobileSupabase || !emailInput.trim()) {
      setErrorMsg('Enter your registered email address.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const { error } = await mobileSupabase.auth.resetPasswordForEmail(emailInput.trim(), {
      redirectTo: Linking.createURL('/auth/reset'),
    });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setInfoMsg(`Password reset email sent to ${emailInput.trim()}.`);
    setStep('reset');
  };

  const handleResendVerification = async () => {
    if (!mobileSupabase || !emailInput.trim()) return;
    setBusy(true);
    const { error } = await mobileSupabase.auth.resend({
      type: 'signup',
      email: emailInput.trim(),
    });
    setBusy(false);
    setInfoMsg(error ? error.message : 'Verification email re-sent.');
  };

  const handleUpdatePassword = async () => {
    if (!mobileSupabase || newPasswordInput.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    const { error } = await mobileSupabase.auth.updateUser({ password: newPasswordInput });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setInfoMsg('Password updated successfully.');
    setStep('signin');
  };

  const handleSaveOnboarding = async () => {
    setBusy(true);
    await updateUserDietaryProfile(allergies, dietPrefs, nameInput.trim() || undefined);
    setBusy(false);
    closeAuthModal();
  };

  const toggleItem = (list: string[], setter: (v: string[]) => void, id: string) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  return (
    <Modal visible={authModalVisible} animationType="slide" presentationStyle="pageSheet" onRequestClose={closeAuthModal}>
      <KeyboardAvoidingView
        style={[styles.root, { backgroundColor: theme.bgForest }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.topBar, { borderBottomColor: theme.borderSubtle }]}>
          {step !== 'welcome' ? (
            <Pressable onPress={() => setStep('welcome')} style={styles.navIcon}>
              <ArrowLeft color={theme.textPrimary} size={20} />
            </Pressable>
          ) : (
            <View style={{ width: 36 }} />
          )}
          <Text style={[styles.topTitle, { color: theme.textPrimary }]}>ScanSafe Account</Text>
          <Pressable onPress={closeAuthModal} style={styles.navIcon}>
            <X color={theme.textPrimary} size={20} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {!isSupabaseConfigured && (
            <View style={[styles.noticeBox, { borderColor: theme.cautionAccent, backgroundColor: theme.cautionBg }]}>
              <Text style={[styles.noticeText, { color: theme.cautionAccent }]}>
                Set EXPO_PUBLIC_SUPABASE_URL &amp; EXPO_PUBLIC_SUPABASE_ANON_KEY in mobile-app/.env to enable live sign-in.
              </Text>
            </View>
          )}

          {errorMsg && (
            <View style={[styles.noticeBox, { borderColor: theme.dangerAccent, backgroundColor: theme.dangerBg }]}>
              <Text style={[styles.noticeText, { color: theme.dangerAccent }]}>{errorMsg}</Text>
            </View>
          )}
          {infoMsg && (
            <View style={[styles.noticeBox, { borderColor: theme.emeraldBright, backgroundColor: theme.safeBg }]}>
              <Text style={[styles.noticeText, { color: theme.softMint }]}>{infoMsg}</Text>
            </View>
          )}

          {step === 'welcome' && (
            <View style={styles.section}>
              <View style={styles.logoCenter}>
                <ShieldMark size={56} />
                <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
                  SCAN<Text style={{ color: theme.emeraldBright }}>SAFE</Text> 2.1
                </Text>
                <Text style={[styles.heroSub, { color: theme.textSecondary }]}>
                  Sign in with your existing scansafe.co.in account to synchronize scan history, saved pantry items, Family Shield, and credits across Web, Android, and iPhone.
                </Text>
              </View>

              <Pressable
                onPress={() => setStep('signin')}
                style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}
              >
                <Mail color="#FFFFFF" size={18} />
                <Text style={styles.primaryBtnText}>Sign In with Email</Text>
              </Pressable>

              <Pressable
                onPress={() => setStep('signup')}
                style={[styles.secondaryBtn, { borderColor: theme.borderActive, backgroundColor: theme.cardElevated }]}
              >
                <UserIcon color={theme.softMint} size={18} />
                <Text style={[styles.secondaryBtnText, { color: theme.softMint }]}>Create New Account</Text>
              </Pressable>

              <Pressable
                onPress={handleGoogleSignIn}
                style={[styles.secondaryBtn, { borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              >
                <Text style={[styles.secondaryBtnText, { color: theme.textPrimary }]}>Continue with Google</Text>
              </Pressable>

              {(Platform.OS === 'ios' || appleSupported) && (
                <Pressable
                  onPress={handleAppleSignIn}
                  style={[styles.secondaryBtn, { borderColor: theme.borderSubtle, backgroundColor: '#000000' }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: '#FFFFFF' }]}>Sign in with Apple</Text>
                </Pressable>
              )}

              <Pressable onPress={closeAuthModal} style={styles.linkBtn}>
                <Text style={[styles.linkText, { color: theme.textMuted }]}>
                  Continue as Guest (local-only, no cloud sync or credits)
                </Text>
              </Pressable>
            </View>
          )}

          {step === 'signin' && (
            <View style={styles.section}>
              <Text style={[styles.stepHead, { color: theme.textPrimary }]}>Email Sign In</Text>
              <TextInput
                value={emailInput}
                onChangeText={setEmailInput}
                placeholder="Email address"
                placeholderTextColor={theme.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              />
              <TextInput
                value={passwordInput}
                onChangeText={setPasswordInput}
                placeholder="Password"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              />
              <Pressable onPress={handleEmailSignIn} disabled={busy} style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryBtnText}>Sign In</Text>}
              </Pressable>
              <Pressable onPress={() => setStep('forgot')} style={styles.linkBtn}>
                <Text style={[styles.linkText, { color: theme.emeraldBright }]}>Forgot password?</Text>
              </Pressable>
            </View>
          )}

          {step === 'signup' && (
            <View style={styles.section}>
              <Text style={[styles.stepHead, { color: theme.textPrimary }]}>Create ScanSafe Account</Text>
              <TextInput
                value={nameInput}
                onChangeText={setNameInput}
                placeholder="Full name"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              />
              <TextInput
                value={emailInput}
                onChangeText={setEmailInput}
                placeholder="Email address"
                placeholderTextColor={theme.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              />
              <TextInput
                value={passwordInput}
                onChangeText={setPasswordInput}
                placeholder="Password (min 6 characters)"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              />
              <Pressable onPress={handleCreateAccount} disabled={busy} style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryBtnText}>Create Account &amp; Continue</Text>}
              </Pressable>
            </View>
          )}

          {step === 'forgot' && (
            <View style={styles.section}>
              <Text style={[styles.stepHead, { color: theme.textPrimary }]}>Forgot Password</Text>
              <TextInput
                value={emailInput}
                onChangeText={setEmailInput}
                placeholder="Registered email address"
                placeholderTextColor={theme.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              />
              <Pressable onPress={handleForgotPassword} disabled={busy} style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryBtnText}>Send Reset Link</Text>}
              </Pressable>
            </View>
          )}

          {step === 'verify' && (
            <View style={styles.section}>
              <CheckCircle2 color={theme.emeraldBright} size={42} />
              <Text style={[styles.stepHead, { color: theme.textPrimary }]}>Verify Your Email</Text>
              <Text style={[styles.heroSub, { color: theme.textSecondary }]}>
                Open the verification email sent to {emailInput}, then return here and sign in.
              </Text>
              <Pressable onPress={handleResendVerification} style={[styles.secondaryBtn, { borderColor: theme.borderActive }]}>
                <Text style={[styles.secondaryBtnText, { color: theme.softMint }]}>Resend Verification Email</Text>
              </Pressable>
              <Pressable onPress={() => setStep('signin')} style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}>
                <Text style={styles.primaryBtnText}>Back to Sign In</Text>
              </Pressable>
            </View>
          )}

          {step === 'reset' && (
            <View style={styles.section}>
              <Text style={[styles.stepHead, { color: theme.textPrimary }]}>Reset Password</Text>
              <TextInput
                value={newPasswordInput}
                onChangeText={setNewPasswordInput}
                placeholder="Enter new password"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              />
              <Pressable onPress={handleUpdatePassword} disabled={busy} style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}>
                <Text style={styles.primaryBtnText}>Save New Password</Text>
              </Pressable>
            </View>
          )}

          {step === 'onboarding' && (
            <View style={styles.section}>
              <ShieldCheck color={theme.emeraldBright} size={32} />
              <Text style={[styles.stepHead, { color: theme.textPrimary }]}>
                Profile &amp; Dietary Onboarding
              </Text>
              <Text style={[styles.heroSub, { color: theme.textSecondary }]}>
                {userEmail ? `Signed in as ${userEmail}. ` : ''}Customize your name and food restrictions so ScanSafe 2.1 checks every label for you.
              </Text>
              <TextInput
                value={nameInput}
                onChangeText={setNameInput}
                placeholder="Display Name"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              />
              <Text style={[styles.subLabel, { color: theme.softMint }]}>Allergies</Text>
              <View style={styles.pillGrid}>
                {SUPPORTED_ALLERGIES.map((a) => {
                  const active = allergies.includes(a.id);
                  return (
                    <Pressable
                      key={a.id}
                      onPress={() => toggleItem(allergies, setAllergies, a.id)}
                      style={[
                        styles.pill,
                        {
                          borderColor: active ? theme.dangerAccent : theme.borderSubtle,
                          backgroundColor: active ? theme.dangerBg : theme.bgSurfaceDark,
                        },
                      ]}
                    >
                      <Text style={{ color: active ? theme.dangerAccent : theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                        {a.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.subLabel, { color: theme.softMint }]}>Dietary Preferences</Text>
              <View style={styles.pillGrid}>
                {SUPPORTED_DIET_PREFS.map((p) => {
                  const active = dietPrefs.includes(p);
                  return (
                    <Pressable
                      key={p}
                      onPress={() => toggleItem(dietPrefs, setDietPrefs, p)}
                      style={[
                        styles.pill,
                        {
                          borderColor: active ? theme.emeraldBright : theme.borderSubtle,
                          backgroundColor: active ? theme.cardElevated : theme.bgSurfaceDark,
                        },
                      ]}
                    >
                      <Text style={{ color: active ? theme.softMint : theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                        {p}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable onPress={handleSaveOnboarding} disabled={busy} style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryBtnText}>Save Preferences</Text>}
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1 },
  navIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 16, fontWeight: '800' },
  body: { padding: 20, gap: 14, paddingBottom: 44 },
  section: { gap: 12 },
  logoCenter: { alignItems: 'center', gap: 10, paddingVertical: 12 },
  heroTitle: { fontSize: 24, fontWeight: '900', letterSpacing: -0.4 },
  heroSub: { fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
  stepHead: { fontSize: 20, fontWeight: '800' },
  subLabel: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 14 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  secondaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, borderRadius: 14, borderWidth: 1 },
  secondaryBtnText: { fontSize: 14.5, fontWeight: '700' },
  linkBtn: { paddingVertical: 8, alignItems: 'center' },
  linkText: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  noticeBox: { borderWidth: 1, borderRadius: 12, padding: 12 },
  noticeText: { fontSize: 13, fontWeight: '600' },
  pillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 7 },
});
