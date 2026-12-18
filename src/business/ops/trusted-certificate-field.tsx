import { Button, Field, FieldDescription, FieldLabel } from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useReadPanelCertificate } from '@/api/ops'
import { getErrorMessage } from '@/lib/api-client'

interface TrustedCertificateFieldProps {
  /** 表单里当前填的面板地址(可能还没保存),读的就是它的证书。 */
  address: string
  disabled: boolean
  /** 信任的证书指纹;空串表示正常校验。 */
  value: string
  onChange: (fingerprint: string) => void
}

/**
 * 面板用自签证书开了 HTTPS 时,只认它的那一张。
 *
 * 先读出来给人核对,再由人点「信任」—— 读到的可能是中间人的证书,不能自动信任。没有「跳过验证」这个选项。
 */
export function TrustedCertificateField({
  address,
  disabled,
  onChange,
  value,
}: TrustedCertificateFieldProps) {
  const { t } = useTranslation('common')
  const read = useReadPanelCertificate()
  // 读完又改了地址的话,那份结果就不是这个面板的了。
  const presented = read.variables?.address === address ? read.data?.fingerprint : undefined

  const trust = (fingerprint: string) => {
    onChange(fingerprint)
    read.reset()
  }

  return (
    <Field>
      <FieldLabel>{t('ops.panel.fields.certificate.label')}</FieldLabel>
      <div className='flex flex-col gap-3 rounded-lg border p-3 text-sm'>
        {value === '' ? (
          <p className='text-muted-foreground'>{t('ops.panel.fields.certificate.none')}</p>
        ) : (
          <Fingerprint label={t('ops.panel.fields.certificate.trusted')} value={value} />
        )}
        {presented === undefined ? null : presented === value ? (
          <p>{t('ops.panel.fields.certificate.unchanged')}</p>
        ) : (
          <>
            <Fingerprint label={t('ops.panel.fields.certificate.presented')} value={presented} />
            <p className='text-destructive'>{t('ops.panel.fields.certificate.compare')}</p>
          </>
        )}
        <div className='flex flex-wrap gap-2'>
          {presented !== undefined && presented !== value ? (
            <Button disabled={disabled} size='sm' type='button' onClick={() => trust(presented)}>
              {t('ops.panel.fields.certificate.trust')}
            </Button>
          ) : null}
          <Button
            disabled={disabled || read.isPending}
            size='sm'
            type='button'
            variant='outline'
            onClick={() =>
              read.mutate(
                { address },
                {
                  onError: error => {
                    toast.error(getErrorMessage(error))
                  },
                },
              )
            }
          >
            {read.isPending
              ? t('ops.panel.fields.certificate.reading')
              : t('ops.panel.fields.certificate.read')}
          </Button>
          {value === '' ? null : (
            <Button
              disabled={disabled}
              size='sm'
              type='button'
              variant='outline'
              onClick={() => trust('')}
            >
              {t('ops.panel.fields.certificate.forget')}
            </Button>
          )}
        </div>
      </div>
      <FieldDescription>{t('ops.panel.fields.certificate.hint')}</FieldDescription>
    </Field>
  )
}

function Fingerprint({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className='text-muted-foreground'>{label}</div>
      <code className='font-mono break-all'>{value}</code>
    </div>
  )
}
