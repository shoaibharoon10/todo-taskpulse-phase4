'use client';

import { useState } from 'react';
import { authClient } from '@/lib/auth-client';
import { useLanguage } from '@/context/LanguageContext';

const t = {
  en: {
    heading: 'Sign In',
    subheading: 'Access your account',
    emailLabel: 'Email Address',
    emailPlaceholder: 'Email Address',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Password',
    submitBtn: 'Sign In',
    submitting: 'Please wait...',
    noAccount: "Don't have an account? Create one",
    backHome: '← Back to Home',
    successMsg: 'Login successful! Redirecting...',
    switchLabel: 'اردو',
  },
  ur: {
    heading: 'سائن ان کریں',
    subheading: 'اپنے اکاؤنٹ میں داخل ہوں',
    emailLabel: 'ای میل اڈریس',
    emailPlaceholder: 'ای میل اڈریس',
    passwordLabel: 'پاس ورڈ',
    passwordPlaceholder: 'پاس ورڈ',
    submitBtn: 'سائن ان کریں',
    submitting: 'عمل جاری ہے...',
    noAccount: 'اکاؤنٹ نہیں ہے؟ ابھی بنائیں',
    backHome: '← گھر واپس جائیں',
    successMsg: 'لاگ ان کامیاب! ری ڈائریکٹ ہو رہا ہے...',
    switchLabel: 'English',
  },
} as const;

export default function SignInPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isPending, setIsPending] = useState(false);

  const { lang, toggleLang } = useLanguage();
  const tx = t[lang];
  const isUrdu = lang === 'ur';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPending(true);
    setError('');

    try {
      const response = await authClient.signIn.email({ email, password });

      if (response?.error) {
        throw new Error(response.error.message || 'Login failed');
      }

      setSuccess(tx.successMsg);
      setTimeout(() => {
        window.location.href = '/dashboard';
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8"
      dir={isUrdu ? 'rtl' : 'ltr'}
    >
      {/* Language toggle — fixed to top-right, always LTR */}
      <div className="fixed top-4 right-4" dir="ltr">
        <button
          onClick={toggleLang}
          className="px-3 py-1 rounded-full border border-indigo-300 text-indigo-600 hover:bg-indigo-50 text-sm font-medium transition-colors bg-white shadow-sm"
        >
          🌐 {tx.switchLabel}
        </button>
      </div>

      <div className="max-w-md w-full space-y-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            {tx.heading}
          </h2>
          <p className="mt-2 text-center text-sm text-gray-600">
            {tx.subheading}
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {error && (
            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative" role="alert">
              {error}
            </div>
          )}
          {success && (
            <div className="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded relative" role="alert">
              {success}
            </div>
          )}

          <div className="rounded-md shadow-sm -space-y-px">
            <div>
              <label htmlFor="email-address" className="sr-only">
                {tx.emailLabel}
              </label>
              <input
                id="email-address"
                name="email"
                type="email"
                autoComplete="email"
                required
                dir="auto"
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-t-md focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 focus:z-10 sm:text-sm"
                placeholder={tx.emailPlaceholder}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="password" className="sr-only">
                {tx.passwordLabel}
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                dir="auto"
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-b-md focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 focus:z-10 sm:text-sm"
                placeholder={tx.passwordPlaceholder}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={isPending}
              className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-md text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50"
            >
              {isPending ? tx.submitting : tx.submitBtn}
            </button>
          </div>

          <div className="text-center mt-4 space-y-2">
            <div>
              <a href="/sign-up" className="font-medium text-indigo-600 hover:text-indigo-500">
                {tx.noAccount}
              </a>
            </div>
            <div>
              <a href="/" className="font-medium text-gray-500 hover:text-gray-900 text-sm">
                {tx.backHome}
              </a>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
