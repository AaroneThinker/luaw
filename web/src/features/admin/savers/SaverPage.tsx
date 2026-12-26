import {
  ArrowLeft,
  BadgeCheck,
  FileText,
  ImageUp,
  UserRound,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { ReasonDialog } from '@/components/reason-dialog';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useMe } from '@/features/auth/auth';
import { errorMessage } from '@/lib/api';
import { clockTime, dateTime, timeAgo } from '@/lib/dates';
import { formatAmountInput, parseAmountInput } from '@/lib/format';
import {
  useApproveSaver,
  useAuthImage,
  useConfirmPhone,
  useCurrencies,
  useOpenAccount,
  useRejectSaver,
  useRequestWithdrawal,
  useSaver,
  useSendPhoneCode,
  useUploadPhoto,
  type Account,
  type PhotoKind,
  type Saver,
} from './api';
import { SaverStatusBadge } from './SaverStatusBadge';

export function SaverPage() {
  const { id } = useParams<{ id: string }>();
  const saver = useSaver(id!);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link
        to="/admin/savers"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Savers
      </Link>
      {saver.isPending && <ListSkeleton rows={6} />}
      {saver.isError && <LoadError error={saver.error} />}
      {saver.data && <SaverDetails saver={saver.data} />}
    </div>
  );
}

function SaverDetails({ saver }: { saver: Saver }) {
  const photo = useAuthImage(saver.photoUrl);
  const isSuperAdmin = useMe().data?.role === 'SUPER_ADMIN';

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
          {photo.src ? (
            <img src={photo.src} alt="" className="size-full object-cover" />
          ) : (
            <UserRound className="size-8 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {saver.fullName}
          </h1>
          <p className="text-sm text-muted-foreground">
            {saver.customerNumber ?? 'No customer number'}
            {saver.username && ` · ${saver.username}`}
          </p>
        </div>
        <SaverStatusBadge status={saver.status} />
      </div>
      {isSuperAdmin && (
        <Link
          to={`/admin/audit-log?entityType=user&entityId=${saver.id}`}
          className="-mt-3 inline-block text-sm text-muted-foreground underline hover:text-foreground"
        >
          History of this saver
        </Link>
      )}

      {saver.status === 'PENDING' ? (
        <>
          <ReviewCard saver={saver} />
          <div className="grid gap-6 lg:grid-cols-2">
            <PhoneCard saver={saver} />
            <DetailsCard saver={saver} />
          </div>
          <PhotosCard saver={saver} />
          <AccountsCard saver={saver} />
        </>
      ) : (
        <>
          <AccountsCard saver={saver} />
          <div className="grid gap-6 lg:grid-cols-2">
            <PhoneCard saver={saver} />
            <DetailsCard saver={saver} />
          </div>
          <PhotosCard saver={saver} />
        </>
      )}
    </>
  );
}

/**
 * A sign-up from the app, waiting for staff. Approving lets the saver sign
 * in; rejecting deactivates the sign-up (it is never deleted).
 */
function ReviewCard({ saver }: { saver: Saver }) {
  const approve = useApproveSaver(saver.id);
  const reject = useRejectSaver(saver.id);
  const navigate = useNavigate();
  const back = () => navigate('/admin/approvals');

  return (
    <Card className="border-amber-300 dark:border-amber-500/40">
      <CardHeader>
        <CardTitle>Review this sign-up</CardTitle>
        <CardDescription>
          {saver.fullName} signed up in the app {timeAgo(saver.createdAt)}.
          Check that the photo and national ID below match the name and ID
          number. They can&apos;t sign in or save until approved.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!saver.phoneVerified && (
          <Alert>
            <AlertDescription>
              The phone number isn&apos;t confirmed yet. If the saver is here,
              confirm it below with a code. Otherwise they can confirm it in the
              app.
            </AlertDescription>
          </Alert>
        )}
        {approve.isError && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(approve.error)}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={approve.isPending}
            onClick={() =>
              approve.mutate(undefined, {
                onSuccess: () => {
                  toast.success(
                    `Approved. ${saver.fullName} can now sign in to the app.`,
                  );
                  back();
                },
              })
            }
          >
            {approve.isPending ? 'Approving…' : 'Approve sign-up'}
          </Button>
          <ReasonDialog
            trigger="Reject"
            title="Reject this sign-up?"
            description="The sign-up is deactivated, not deleted. The person gets your reason by SMS, and it is kept in the audit log."
            confirmLabel="Reject sign-up"
            pendingLabel="Rejecting…"
            placeholder="For example: the ID photo doesn't match the name"
            onConfirm={async (reason) => {
              await reject.mutateAsync(reason);
              toast.success('Sign-up rejected.');
              back();
            }}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function AccountsCard({ saver }: { saver: Saver }) {
  const canWithdraw = saver.status === 'ACTIVE';
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <CardTitle>Accounts</CardTitle>
          <CardDescription>
            Available is the balance less withdrawals not yet paid out.
          </CardDescription>
        </div>
        {saver.status === 'ACTIVE' && <OpenAccountButton saver={saver} />}
      </CardHeader>
      <CardContent>
        {saver.accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No accounts yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="text-right">Available</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saver.accounts.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-medium">
                    {a.accountNumber}
                  </TableCell>
                  <TableCell>
                    {a.status === 'ACTIVE' ? (
                      'Active'
                    ) : (
                      <Badge variant="secondary">
                        {a.status === 'FROZEN' ? 'Frozen' : 'Closed'}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {a.currency} {a.balanceFormatted}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {a.currency} {a.availableFormatted}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm" asChild>
                        <Link
                          to={`/admin/savers/${saver.id}/accounts/${a.id}/statement`}
                          aria-label={`Statement for ${a.accountNumber}`}
                        >
                          <FileText aria-hidden />
                          Statement
                        </Link>
                      </Button>
                      {canWithdraw &&
                        a.status === 'ACTIVE' &&
                        Number(a.available) > 0 && (
                          <WithdrawForSaverButton saver={saver} account={a} />
                        )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function OpenAccountButton({ saver }: { saver: Saver }) {
  const currencies = useCurrencies();
  const openAccount = useOpenAccount(saver.id);
  const [open, setOpen] = useState(false);
  const have = new Set(saver.accounts.map((a) => a.currency));
  const choices = (currencies.data ?? []).filter((c) => !have.has(c.code));
  const [code, setCode] = useState('');
  const chosen = choices.some((c) => c.code === code) ? code : choices[0]?.code;

  if (currencies.data && choices.length === 0) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) openAccount.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Open another account
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return;
            openAccount.mutate(chosen, {
              onSuccess: () => {
                setOpen(false);
                toast.success(`${chosen} account opened.`);
              },
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Open another account</DialogTitle>
            <DialogDescription>
              For {saver.fullName}, in a currency they don&apos;t save in yet.
            </DialogDescription>
          </DialogHeader>
          {currencies.isError && <LoadError error={currencies.error} />}
          <Field id="open-currency" label="Currency">
            {({ id }) => (
              <NativeSelect
                id={id}
                value={chosen ?? ''}
                onChange={(e) => setCode(e.target.value)}
                className="w-full"
              >
                {choices.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          {openAccount.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {errorMessage(openAccount.error)}
              </AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={!chosen || openAccount.isPending}>
              {openAccount.isPending ? 'Opening…' : 'Open account'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Compares two plain amounts like "1250000" and "350000.5". */
function moreThan(a: string, b: string) {
  return Number(a) > Number(b);
}

/**
 * Staff ask to withdraw for a saver who has no app. The saver gets an SMS at
 * once, and someone else must approve it and pay it out.
 */
function WithdrawForSaverButton({
  saver,
  account,
}: {
  saver: Saver;
  account: Account;
}) {
  const currencies = useCurrencies();
  const request = useRequestWithdrawal(saver.id);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const decimals =
    currencies.data?.find((c) => c.code === account.currency)?.decimalPlaces ??
    (account.available.includes('.') ? 2 : 0);
  const plain = parseAmountInput(amount, decimals);
  const amountError = !plain
    ? 'Enter the amount to withdraw.'
    : moreThan(plain, account.available)
      ? `At most ${account.currency} ${account.availableFormatted} is available.`
      : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setAmount('');
          setNote('');
          setTried(false);
          request.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={`Ask to withdraw from ${account.accountNumber}`}
        >
          Ask to withdraw
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (amountError || !plain) return;
            request.mutate(
              {
                accountId: account.id,
                amount: plain,
                ...(note.trim() ? { note: note.trim() } : {}),
              },
              {
                onSuccess: (w) => {
                  setOpen(false);
                  toast.success(
                    'Withdrawal asked for. The saver was told by SMS; someone else must approve it and pay it out.',
                  );
                  navigate(`/admin/withdrawals/${w.id}`);
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Ask to withdraw for {saver.fullName}</DialogTitle>
            <DialogDescription>
              For a saver without the app. They get an SMS at once. Someone
              other than you must approve it and pay it out at the office.
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            {account.accountNumber}: {account.currency}{' '}
            {account.availableFormatted} available
          </p>
          <Field
            id="withdraw-amount"
            label={`Amount (${account.currency})`}
            error={tried ? amountError : undefined}
          >
            {({ id, describedBy }) => (
              <Input
                id={id}
                inputMode="decimal"
                autoComplete="off"
                className="tabular-nums"
                value={amount}
                onChange={(e) =>
                  setAmount(formatAmountInput(e.target.value, decimals))
                }
                aria-invalid={tried && !!amountError}
                aria-describedby={describedBy}
              />
            )}
          </Field>
          <Field id="withdraw-note" label="Note (optional)">
            {({ id }) => (
              <Textarea
                id={id}
                value={note}
                maxLength={255}
                onChange={(e) => setNote(e.target.value)}
                placeholder="For example: school fees"
              />
            )}
          </Field>
          {request.isError && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(request.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={request.isPending}>
              {request.isPending ? 'Sending…' : 'Ask to withdraw'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PhoneCard({ saver }: { saver: Saver }) {
  const sendCode = useSendPhoneCode(saver.id);
  const confirm = useConfirmPhone(saver.id);
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const codeError = /^\d{6}$/.test(code)
    ? undefined
    : 'Enter the 6 digits the saver reads out.';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Phone</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2">
          <span className="font-medium">{saver.phone}</span>
          {saver.phoneVerified ? (
            <Badge variant="secondary" className="bg-primary/10 text-primary">
              <BadgeCheck aria-hidden />
              Confirmed
            </Badge>
          ) : (
            <Badge variant="outline">Not confirmed</Badge>
          )}
        </div>
        {!saver.phoneVerified && saver.status !== 'DEACTIVATED' && (
          <>
            <p className="text-sm text-muted-foreground">
              If the saver is here, send a code to this phone and enter the code
              they read out.
            </p>
            <div className="space-y-2">
              <Button
                variant="outline"
                disabled={sendCode.isPending}
                onClick={() => sendCode.mutate()}
              >
                {sendCode.isPending
                  ? 'Sending…'
                  : sendCode.data
                    ? 'Send a new code'
                    : 'Send code'}
              </Button>
              {sendCode.data && (
                <p className="text-sm text-muted-foreground" role="status">
                  Code sent to {sendCode.data.sentTo}. It works until{' '}
                  {clockTime(sendCode.data.expiresAt)}.
                </p>
              )}
              {sendCode.isError && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {errorMessage(sendCode.error)}
                  </AlertDescription>
                </Alert>
              )}
            </div>
            {sendCode.data && (
              <form
                className="flex flex-wrap items-start gap-2"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  setTried(true);
                  if (codeError) return;
                  confirm.mutate(code, {
                    onSuccess: () => toast.success('Phone confirmed.'),
                  });
                }}
              >
                <div className="space-y-1">
                  <Input
                    aria-label="Code from the saver"
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    inputMode="numeric"
                    autoComplete="off"
                    className="w-32 font-mono tracking-widest"
                    aria-invalid={tried && !!codeError}
                  />
                  {tried && codeError && (
                    <p className="text-sm text-destructive">{codeError}</p>
                  )}
                </div>
                <Button type="submit" disabled={confirm.isPending}>
                  {confirm.isPending ? 'Checking…' : 'Confirm phone'}
                </Button>
              </form>
            )}
            {confirm.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {errorMessage(confirm.error)}
                </AlertDescription>
              </Alert>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function DetailsCard({ saver }: { saver: Saver }) {
  const kin = saver.nextOfKin;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <Item label="National ID">{saver.nationalId ?? '—'}</Item>
          <Item label="Area">{saver.area ?? '—'}</Item>
          <Item label="Email">{saver.email ?? '—'}</Item>
          <Item label="Main currency">{saver.preferredCurrency ?? '—'}</Item>
          <Item label="Next of kin">
            {kin.name ? (
              <>
                {kin.name}
                {kin.relationship && ` (${kin.relationship})`}
                {kin.phone && (
                  <span className="block text-muted-foreground">
                    {kin.phone}
                  </span>
                )}
              </>
            ) : (
              '—'
            )}
          </Item>
          <Item label="Savings card">
            {saver.nfcCardUid
              ? 'NFC card linked'
              : 'QR code in their app and saver portal'}
          </Item>
          <Item label="Registered">
            {dateTime(saver.registeredAt ?? saver.createdAt)}
          </Item>
          {saver.approvedAt && (
            <Item label="Approved">{dateTime(saver.approvedAt)}</Item>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}

function PhotosCard({ saver }: { saver: Saver }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Photos</CardTitle>
        <CardDescription>
          JPEG, PNG or WebP, up to 5 MB. A new one replaces the old.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 sm:grid-cols-2">
        <PhotoSlot
          saver={saver}
          kind="photo"
          label="Photo"
          url={saver.photoUrl}
        />
        <PhotoSlot
          saver={saver}
          kind="id-photo"
          label="National ID"
          url={saver.nationalIdPhotoUrl}
        />
      </CardContent>
    </Card>
  );
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function PhotoSlot({
  saver,
  kind,
  label,
  url,
}: {
  saver: Saver;
  kind: PhotoKind;
  label: string;
  url: string | null;
}) {
  const image = useAuthImage(url);
  const upload = useUploadPhoto(saver.id, kind);
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const inputId = `upload-${kind}`;

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex aspect-4/3 items-center justify-center overflow-hidden rounded-md border bg-muted/40">
        {image.src ? (
          <img
            src={image.src}
            alt={`${label} of ${saver.fullName}`}
            className="size-full object-contain"
          />
        ) : (
          <span className="text-sm text-muted-foreground">
            {url && !image.isError ? 'Loading…' : 'None yet'}
          </span>
        )}
      </div>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={PHOTO_TYPES.join(',')}
        className="sr-only"
        aria-label={`Choose ${label.toLowerCase()} file`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setProblem(null);
          if (!PHOTO_TYPES.includes(file.type)) {
            setProblem('Choose a JPEG, PNG or WebP image.');
            return;
          }
          if (file.size > MAX_PHOTO_BYTES) {
            setProblem('That image is over 5 MB. Choose a smaller one.');
            return;
          }
          upload.mutate(file, {
            onSuccess: () => toast.success(`${label} saved.`),
          });
        }}
      />
      <Button
        variant="outline"
        size="sm"
        disabled={upload.isPending}
        onClick={() => input.current?.click()}
      >
        <ImageUp aria-hidden />
        {upload.isPending
          ? 'Uploading…'
          : url
            ? `Replace ${label.toLowerCase()}`
            : `Add ${label.toLowerCase()}`}
      </Button>
      {(problem ?? upload.error) && (
        <Alert variant="destructive">
          <AlertDescription>
            {problem ?? errorMessage(upload.error)}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function Item({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}
