"use client";

import { type ChangeEvent, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { AvatarUploadField } from "@/features/profile/components/avatar-upload-field";
import {
  AVATAR_ALLOWED_MIMES,
  AVATAR_MAX_BYTES,
  createProfileDetailsSchema,
  mapProfileErrorCode,
  type ProfileDetailsInput,
} from "@/features/profile/profile.schemas";
import { uploadAvatarAction } from "@/features/profile/server/profile.actions";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";
import type { SessionUser } from "@/lib/auth/session.types";

function getAvatarFileError(
  file: File,
): "UNSUPPORTED_MIME" | "EMPTY_FILE" | "FILE_TOO_LARGE" | null {
  if (
    !AVATAR_ALLOWED_MIMES.includes(
      file.type as (typeof AVATAR_ALLOWED_MIMES)[number],
    )
  ) {
    return "UNSUPPORTED_MIME";
  }
  if (file.size === 0) {
    return "EMPTY_FILE";
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return "FILE_TOO_LARGE";
  }
  return null;
}

/**
 * Form allowing the signed-in user to update display name, upload an avatar, or set an avatar URL.
 */
export function ProfileDetailsForm({ user }: { user: SessionUser }) {
  const router = useRouter();
  const t = useTranslations("Profile.details");
  const tErrors = useTranslations("Profile.errors");
  const [serverError, setServerError] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  const schema = useMemo(
    () =>
      createProfileDetailsSchema({
        nameRequired: tErrors("nameRequired"),
        invalidImageUrl: tErrors("invalidImageUrl"),
      }),
    [tErrors],
  );

  const form = useForm<ProfileDetailsInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: user.name,
      image: user.image ?? "",
    },
  });

  const watchedName = useWatch({ control: form.control, name: "name" });
  const watchedImage = useWatch({ control: form.control, name: "image" });

  async function handleAvatarFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    setServerError(null);
    const fileError = getAvatarFileError(file);
    if (fileError) {
      setServerError(tErrors(fileError));
      return;
    }

    setIsUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.set("file", file);
      const result = await uploadAvatarAction(formData);
      if (!result.ok) {
        setServerError(tErrors(result.errorCode));
        return;
      }

      form.setValue("image", result.imageUrl, { shouldValidate: true });
      toast.add({
        type: "success",
        title: t("avatarUploadSuccessToast"),
      });
      router.refresh();
    } catch {
      setServerError(tErrors("GENERIC"));
    } finally {
      setIsUploadingAvatar(false);
    }
  }

  async function onSubmit(values: ProfileDetailsInput) {
    setServerError(null);

    try {
      const response = await authClient.updateUser({
        name: values.name.trim(),
        image: values.image.trim() || null,
      });

      if (response.error) {
        setServerError(tErrors(mapProfileErrorCode(response.error.code)));
        return;
      }

      toast.add({
        type: "success",
        title: t("successToast"),
      });
      router.refresh();
    } catch {
      setServerError(tErrors("GENERIC"));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
          <FieldGroup>
            {serverError ? (
              <Alert variant="destructive">
                <AlertCircleIcon aria-hidden="true" />
                <AlertTitle>{serverError}</AlertTitle>
                <AlertDescription>{t("description")}</AlertDescription>
              </Alert>
            ) : null}

            <AvatarUploadField
              name={watchedName || user.name}
              imageUrl={watchedImage}
              isUploading={isUploadingAvatar}
              onFileChange={handleAvatarFileChange}
            />

            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="profile-name">
                    {t("nameLabel")}
                  </FieldLabel>
                  <Input
                    {...field}
                    id="profile-name"
                    type="text"
                    autoComplete="name"
                    placeholder={t("namePlaceholder")}
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : null}
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="image"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="profile-image">
                    {t("imageLabel")}
                  </FieldLabel>
                  <Input
                    {...field}
                    id="profile-image"
                    type="text"
                    placeholder={t("imagePlaceholder")}
                    aria-invalid={fieldState.invalid}
                  />
                  <FieldDescription>{t("imageHint")}</FieldDescription>
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : null}
                </Field>
              )}
            />

            <Button
              type="submit"
              className="w-fit"
              disabled={form.formState.isSubmitting || isUploadingAvatar}
            >
              {form.formState.isSubmitting ? (
                <Spinner data-icon="inline-start" />
              ) : null}
              <span>
                {form.formState.isSubmitting
                  ? t("savingButton")
                  : t("submitButton")}
              </span>
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
