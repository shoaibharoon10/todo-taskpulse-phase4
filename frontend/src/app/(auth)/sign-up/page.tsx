'use client';

import { useState } from 'react';
import { authClient } from '@/lib/auth-client';
import { useLanguage } from '@/context/LanguageContext';

const t = {
  en: {
    heading: 'Create Account',
    subheading: 'Provide your details below',
    namePlaceholder: 'Full Name',
    nameLabel: 'Full Name',
    emailLabel: 'Email Address',
    emailPlaceholder: 'Email Address',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Password',
    confirmLabel: 'Confirm Password',
    confirmPlaceholder: 'Confirm Password',
    submitBtn: 'Create Account',
    submitting: 'Please wait...',
    hasAccount: 'Already have an account? Sign In',
    backHome: '← Back to Home',
    successMsg: 'Registration successful! Redirecting...',
    passwordMismatch: 'Passwords do not match',
    switchLabel: 'اردو',
  },
  ur: {
    heading: 'اکاؤنٹ بنائیں',
    subheading: 'اپنا تفصیل فراہم کریں',
    namePlaceholder: 'پورا نام',
    nameLabel: 'پورا نام',
    emailLabel: 'ای میل اڈریس',
    emailPlaceholder: 'ای میل اڈریس',
    passwordLabel: 'پاس ورڈ',
    passwordPlaceholder: 'پاس ورڈ',
    confirmLabel: 'پاس ورڈ کی تصدیق',
    confirmPlaceholder: 'پاس ورڈ کی تصدیق',
    submitBtn: 'اکاؤنٹ بنائیں',
    submitting: 'عمل جاری ہے...',
    hasAccount: 'پہلے سے اکاؤنٹ موجود ہے؟ سائن ان کریں',
    backHome: '← گھر واپس جائیں',
    successMsg: 'رجسٹریشن کامیاب! ری ڈائریکٹ ہو رہا ہے...',
    passwordMismatch: 'پاس ورڈ میل نہیں کھاتا',
    switchLabel: 'English',
  },
} as const;

export default function SignUpPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isPending, setIsPending] = useState(false);

  const { lang, toggleLang } = useLanguage();
  const tx = t[lang];
  const isUrdu = lang === 'ur';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (password !== confirmPassword) {
      setError(tx.passwordMismatch);
      return;
    }

    setIsPending(true);
    setError('');

    try {
      const response = await authClient.signUp.email({ email, password, name });

      if (response?.error) {
        throw new Error(response.error.message || 'Registration failed');
      }

      setSuccess(tx.successMsg);
      setTimeout(() => {
        window.location.href = '/dashboard';
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Registration failed');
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
              <label htmlFor="name" className="sr-only">{tx.nameLabel}</label>
              <input
                id="name"
                name="name"
                type="text"
                required
                dir="auto"
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-t-md focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 focus:z-10 sm:text-sm"
                placeholder={tx.namePlaceholder}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="-mt-px">
              <label htmlFor="email-address" className="sr-only">{tx.emailLabel}</label>
              <input
                id="email-address"
                name="email"
                type="email"
                autoComplete="email"
                required
                dir="auto"
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 focus:z-10 sm:text-sm"
                placeholder={tx.emailPlaceholder}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="-mt-px">
              <label htmlFor="password" className="sr-only">{tx.passwordLabel}</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                dir="auto"
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 focus:z-10 sm:text-sm"
                placeholder={tx.passwordPlaceholder}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="-mt-px">
              <label htmlFor="confirm-password" className="sr-only">{tx.confirmLabel}</label>
              <input
                id="confirm-password"
                name="confirm-password"
                type="password"
                required
                dir="auto"
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-b-md focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 focus:z-10 sm:text-sm"
                placeholder={tx.confirmPlaceholder}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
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
              <a href="/sign-in" className="font-medium text-indigo-600 hover:text-indigo-500">
                {tx.hasAccount}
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
