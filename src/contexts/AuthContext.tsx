import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ensureProfileForAuthenticatedUser } from '../lib/bookingUser';
import { Session, User } from '@supabase/supabase-js';

export interface Profile {
  id: string;
  full_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  role: string;
}

interface AuthContextType {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isAdmin: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const bootstrapSession = async () => {
      try {
        const { data: { session: cachedSession } } = await supabase.auth.getSession();
        if (!active) return;

        if (!cachedSession?.user) {
          setSession(null);
          setUser(null);
          setLoading(false);
          return;
        }

        // Verify cached session against auth server so stale/revoked tokens are cleared
        const { data: { user: verifiedUser }, error: verifyError } = await supabase.auth.getUser();
        if (!active) return;

        if (verifyError || !verifiedUser) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          if (!active) return;
          setSession(null);
          setUser(null);
          setProfile(null);
          setLoading(false);
          return;
        }

        setSession(cachedSession);
        setUser(verifiedUser);
        await fetchProfile(verifiedUser);
      } catch {
        if (active) setLoading(false);
      }
    };

    void bootstrapSession();

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        void fetchProfile(nextSession.user);
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const fetchProfile = async (authUser: User) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      if (error) {
        console.error('Error fetching profile:', error);
      } else if (data) {
        setProfile(data);
      } else {
        const ensured = await ensureProfileForAuthenticatedUser(authUser);
        if (ensured.deletedAuthUser) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          setSession(null);
          setUser(null);
          setProfile(null);
          return;
        }
        if (ensured.ok) {
          const { data: created } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', authUser.id)
            .maybeSingle();
          if (created) {
            setProfile(created);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const value = {
    session,
    user,
    profile,
    loading,
    isAdmin: profile?.role === 'Admin' || profile?.role === 'Super Admin',
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
