import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, errorMessage, type TokenPair } from '@/lib/api';
import { homeFor, useAuth, useMe } from './auth';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z
      .string()
      .min(8, 'Use at least 8 characters')
      .max(128, 'Use at most 128 characters'),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, {
    path: ['confirm'],
    message: "The passwords don't match",
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ['newPassword'],
    message: 'Choose a password different from the current one',
  });
type Values = z.infer<typeof schema>;

/**
 * Choose a new password. Staff given a temporary password are sent here
 * before anything else. Changing it ends every other session.
 */
export function ChangePasswordPage() {
  const { replaceTokens, logout } = useAuth();
  const me = useMe();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const forced = me.data?.mustChangePassword ?? false;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setError(null);
    try {
      const { data } = await api.post<TokenPair>('/users/me/password', {
        currentPassword,
        newPassword,
      });
      replaceTokens(data);
      toast.success('Your password is changed.');
      navigate(me.data ? homeFor(me.data.role) : '/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  });

  const field = (name: keyof Values, label: string, autoComplete: string) => (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        type="password"
        autoComplete={autoComplete}
        aria-invalid={!!errors[name]}
        {...register(name)}
      />
      {errors[name] && (
        <p className="text-sm text-destructive">{errors[name]?.message}</p>
      )}
    </div>
  );

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Choose a new password</CardTitle>
          <CardDescription>
            {forced
              ? 'You signed in with a temporary password. Choose your own to continue.'
              : 'You will stay signed in here; other sessions are signed out.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {field(
              'currentPassword',
              forced ? 'Temporary password' : 'Current password',
              'current-password',
            )}
            {field('newPassword', 'New password', 'new-password')}
            {field('confirm', 'New password again', 'new-password')}
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : 'Save password'}
            </Button>
            {forced && (
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => void logout()}
              >
                Sign out
              </Button>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
