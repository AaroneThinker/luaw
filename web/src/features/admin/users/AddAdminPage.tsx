import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { errorMessage } from '@/lib/api';
import {
  adminSchema,
  toAdminDetails,
  type AdminOutput,
  type AdminValues,
} from './admin-form';
import { AdminFields } from './AdminFields';
import { useAddAdmin, type WithTemporaryPassword } from './api';
import { TemporaryPassword } from './TemporaryPassword';

const BLANK: AdminValues = { fullName: '', username: '', phone: '', email: '' };

/**
 * Super Admin: add an Admin. The API makes a temporary password and gives
 * it back only in this answer, so it is shown here, once.
 */
export function AddAdminPage() {
  const addAdmin = useAddAdmin();
  const [added, setAdded] = useState<WithTemporaryPassword | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdminValues, unknown, AdminOutput>({
    resolver: zodResolver(adminSchema),
    defaultValues: BLANK,
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      setAdded(await addAdmin.mutateAsync(toAdminDetails(values)));
    } catch {
      // Shown from addAdmin.error below.
    }
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        to="/admin/users"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Staff
      </Link>

      {added ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="text-xl font-semibold">
                {added.user.fullName} is added
              </h1>
            </CardTitle>
            <CardDescription>
              They sign in as{' '}
              <span className="font-medium text-foreground">
                {added.user.username}
              </span>{' '}
              with this temporary password.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <TemporaryPassword
              name={added.user.fullName}
              password={added.temporaryPassword}
            />
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link to={`/admin/users/${added.user.id}`}>
                  Open their page
                </Link>
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setAdded(null);
                  addAdmin.reset();
                  reset(BLANK);
                }}
              >
                Add another Admin
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Add an Admin
            </h1>
            <p className="text-sm text-muted-foreground">
              Admins collect savings, pay out withdrawals at the office and
              register savers. You&apos;ll get a temporary password to give
              them; they choose their own when they first sign in.
            </p>
          </div>

          <form onSubmit={onSubmit} noValidate className="space-y-6">
            <Card>
              <CardContent>
                <AdminFields register={register} errors={errors} />
              </CardContent>
            </Card>

            {addAdmin.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {errorMessage(addAdmin.error)}
                </AlertDescription>
              </Alert>
            )}

            <div className="flex gap-2">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Adding…' : 'Add Admin'}
              </Button>
              <Button variant="outline" asChild>
                <Link to="/admin/users">Cancel</Link>
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
