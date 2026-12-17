import { useEffect, useState } from 'react';

import {
  AppText,
  Button,
  Card,
  InlineMessage,
  ProgressBar,
  Screen,
  SectionHeader,
} from '@/components';
import {
  cancelLocalModelDownload,
  deleteLocalModel,
  downloadLocalModel,
  isBarcodeReaderAvailable,
  isLocalModelSupported,
  isTextReaderAvailable,
  localModelState,
  onLocalModelStateChange,
  type LocalModelState,
} from '@/features/recognition';
import { confirmAction } from '@/lib/confirm';
import { colors } from '@/theme';

const gb = (bytes: number | undefined) =>
  bytes ? `${(bytes / 1e9).toFixed(bytes >= 1e9 ? 2 : 1).replace(/\.?0+$/, '')} GB` : '';

/** How packs and receipts are read: the phone's text reader first, an optional model second. */
export default function ReadingSettings() {
  const [model, setModel] = useState<LocalModelState>(() => localModelState());
  const [error, setError] = useState<string | null>(null);
  useEffect(() => onLocalModelStateChange(setModel), []);

  const text = isTextReaderAvailable();
  const barcodes = isBarcodeReaderAvailable();
  const supported = isLocalModelSupported();

  const download = () => {
    setError(null);
    downloadLocalModel().catch((e: unknown) =>
      setError(e instanceof Error ? e.message : 'The download stopped. Try again.'),
    );
  };

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="reading-settings">
      <Card>
        <SectionHeader title="Text reader" icon="scan" iconColour={colors.accent.mint} />
        <AppText>
          {text
            ? 'Ready. Photos of packs and receipts are read on this phone (Apple Vision on iPhone, Google ML Kit on Android). It works offline and nothing is uploaded for reading.'
            : 'Not in this version of the app. It comes with the next app update; until then, type the details or paste receipt lines.'}
        </AppText>
        {text ? (
          <AppText tone="secondary">
            {barcodes
              ? 'Barcodes printed on a pack photo are read too.'
              : 'Barcodes are read with the live camera scanner.'}
          </AppText>
        ) : null}
        <AppText variant="caption" tone="secondary">
          No reader is perfect: you always check the result once, the first time you add a product.
          After that the barcode, or the name on the receipt, finds it instantly.
        </AppText>
      </Card>

      <Card>
        <SectionHeader title="Backup: on-device AI" icon="star" iconColour={colors.accent.lilac} />
        <AppText tone="secondary">
          Optional. When the text reader misses something (a curved label, a faint table), a small
          AI model running on this phone fills in only the missing fields. It never replaces what
          the text reader read, and its values are marked for you to check.
        </AppText>
        {!supported ? (
          <InlineMessage
            tone="info"
            message={
              text
                ? 'This phone does not have enough memory for the model (it needs at least 3 GB).'
                : 'The model comes with the next app update.'
            }
          />
        ) : model.status === 'ready' ? (
          <>
            <InlineMessage
              tone="success"
              message={`Ready: ${model.model?.title ?? 'model'} (${gb(model.totalBytes)}, licence ${model.model?.licence ?? 'see source'}).`}
            />
            <Button
              label="Delete the model"
              variant="secondary"
              icon="trash"
              onPress={() =>
                void confirmAction({
                  title: 'Delete the AI model?',
                  message: `Frees ${gb(model.totalBytes)}. The text reader keeps working. You can download it again later.`,
                  confirmLabel: 'Delete',
                  destructive: true,
                }).then((yes) => (yes ? deleteLocalModel() : undefined))
              }
            />
          </>
        ) : model.status === 'downloading' ? (
          <>
            <ProgressBar
              value={model.progress ?? 0}
              label="Model download"
              valueText={`${gb(model.bytes)} of ${gb(model.totalBytes)}`}
              colour={colors.accent.lilac}
            />
            <Button label="Pause" variant="secondary" onPress={cancelLocalModelDownload} />
          </>
        ) : (
          <>
            <AppText>
              {`${model.model?.title ?? 'Model'}: ${gb(model.totalBytes)} download, stored on this phone only. Use Wi-Fi.`}
            </AppText>
            {model.progress ? (
              <AppText tone="secondary">{`${Math.round(model.progress * 100)}% already downloaded; it continues where it stopped.`}</AppText>
            ) : null}
            {model.status === 'error' || error ? (
              <InlineMessage
                tone="warning"
                message={error ?? model.error ?? 'The download stopped.'}
              />
            ) : null}
            <Button
              label={model.progress ? 'Continue download' : 'Download the model'}
              icon="download"
              onPress={download}
              testID="reading-download-model"
            />
          </>
        )}
      </Card>
    </Screen>
  );
}
