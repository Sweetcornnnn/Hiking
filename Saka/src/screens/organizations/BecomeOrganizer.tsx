import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../store/authStore';
import { organizationService } from '../../services/organizationService';
import { useRequireAuth } from '../../hooks/useRoleGuard';
import {
  OrgLandscapeShell,
  HeaderButton,
  Banner,
  Field,
  FormInput,
  FormRow,
  FS,
  useOrgUi,
} from '../../components/organizations/OrgLandscapeShell';
import Toast, { type ToastHandle } from '../../components/Toast';

export default function BecomeOrganizer() {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  useRequireAuth();
  const router = useRouter();
  const { profile, loadProfile } = useAuthStore();

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [phone, setPhone] = useState(profile?.contact_number ?? '');
  const [website, setWebsite] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [registrationReference, setRegistrationReference] = useState('');
  const [safetyAgreed, setSafetyAgreed] = useState(false);
  const [createdOrganizationId, setCreatedOrganizationId] = useState<string | null>(null);
  const [reviewApplicationId, setReviewApplicationId] = useState<string | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const toastRef = useRef<ToastHandle>(null);

  useEffect(() => {
    let mounted = true;

    const loadExistingApplication = async () => {
      try {
        const organization = await organizationService.getMyOrganization();
        if (!mounted || !organization) return;

        setCreatedOrganizationId(organization.id);
        if (organization.review_status !== 'pending' || organization.is_verified) {
          router.replace('/organizations/Dashboard');
          return;
        }

        setName(organization.name);
        setSlug(organization.slug);
        setSlugTouched(true);
        setDescription(organization.description ?? '');
        setEmail(organization.contact_email ?? profile?.email ?? '');
        setPhone(organization.contact_phone ?? profile?.contact_number ?? '');
        setWebsite(organization.website ?? '');

        const application = await organizationService.getPendingOrganizationReviewApplication(organization.id);
        if (!mounted || !application) return;

        setReviewApplicationId(application.id);
        setEvidenceUrl(application.organization_evidence_url);
        setRegistrationReference(application.registration_reference ?? '');
        setSafetyAgreed(true);
      } catch (error) {
        if (!mounted) return;
        const message = error instanceof Error ? error.message : 'Unable to load your organizer application.';
        setLoadError(message);
        toastRef.current?.show({
          type: 'error',
          title: 'Could not load application',
          message,
        });
      } finally {
        if (mounted) setLoadingExisting(false);
      }
    };

    void loadExistingApplication();
    return () => {
      mounted = false;
    };
  }, [profile?.contact_number, profile?.email, router]);

  const effectiveSlug = slugTouched ? slug : organizationService.slugify(name);
  const canSubmit =
    name.trim().length >= 2 &&
    effectiveSlug.length >= 2 &&
    evidenceUrl.trim().length >= 8 &&
    safetyAgreed &&
    !loadingExisting &&
    !loadError &&
    !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);

    try {
      if (reviewApplicationId) {
        const { error } = await organizationService.updatePendingOrganizationReviewApplication({
          applicationId: reviewApplicationId,
          organizationEvidenceUrl: evidenceUrl.trim(),
          registrationReference: registrationReference.trim() || undefined,
        });

        if (error) {
          toastRef.current?.show({
            type: 'error',
            title: 'Could not update review application',
            message: error,
          });
          return;
        }

        toastRef.current?.show({
          type: 'success',
          title: 'Review application updated',
          message: 'Your changes have been saved for the pending review.',
        });
        return;
      }

      let organizationId = createdOrganizationId;
      if (!organizationId) {
        const result = await organizationService.createOrganization({
          name: name.trim(),
          slug: effectiveSlug,
          description: description.trim() || undefined,
          contact_email: email.trim() || undefined,
          contact_phone: phone.trim() || undefined,
          website: website.trim() || undefined,
        });

        if (result.error || !result.organizationId) {
          throw new Error(result.error ?? 'Organization was created but no id was returned.');
        }

        organizationId = result.organizationId;
        setCreatedOrganizationId(organizationId);
      }

      const { error: applicationError } =
        await organizationService.submitOrganizationReviewApplication({
          organizationId,
          organizationEvidenceUrl: evidenceUrl.trim(),
          registrationReference: registrationReference.trim() || undefined,
        });

      if (applicationError) {
        toastRef.current?.show({
          type: 'error',
          title: 'Could not submit review application',
          message: `${applicationError} Your organization was created; submit again to retry the application.`,
        });
        return;
      }

      await loadProfile();
      router.replace('/organizations/Dashboard');
    } catch (error) {
      toastRef.current?.show({
        type: 'error',
        title: 'Could not submit application',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <OrgLandscapeShell
      bare
      onBack={() => router.back()}
      backLabel="Back"
      title={reviewApplicationId ? 'Edit review application' : 'Create your organization'}
      subtitle={reviewApplicationId ? 'Pending organizer application' : 'Become an organizer'}
      headerRight={
        <HeaderButton
          icon="checkmark-circle-outline"
          label={reviewApplicationId ? 'Save review changes' : 'Submit for review'}
          variant="primary"
          loading={submitting}
          disabled={!canSubmit}
          onPress={handleSubmit}
        />
      }
    >
      <Banner>
        {reviewApplicationId
          ? 'Update your evidence link or registration reference while your application is pending. Edit organization details from your dashboard profile.'
          : 'Organize hikes, manage attendees, and reach hikers on Saka. Applications are manually reviewed. Your first three event submissions after approval are capped at 10 attendees and reviewed before publication.'}
      </Banner>
      {loadingExisting ? <Text style={styles.footnote}>Checking for a pending application…</Text> : null}
      {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
      {reviewApplicationId ? (
        <Text style={styles.footnote}>Organization: {name}</Text>
      ) : null}

      {!reviewApplicationId ? (
        <>
          <FormRow>
            <Field label="ORGANIZATION NAME">
              <FormInput
                value={name}
                onChangeText={setName}
                placeholder="Trail Partners Co."
                editable={!submitting}
              />
            </Field>
            <Field label="SLUG (URL HANDLE)" hint={`saka.app/org/${effectiveSlug || '…'}`}>
              <FormInput
                value={effectiveSlug}
                onChangeText={(v) => {
                  setSlugTouched(true);
                  setSlug(organizationService.slugify(v));
                }}
                placeholder="trail-partners"
                autoCapitalize="none"
                editable={!submitting}
              />
            </Field>
          </FormRow>

          <Field label="SHORT DESCRIPTION">
            <FormInput
              value={description}
              onChangeText={setDescription}
              placeholder="Weekend ridge hikes around Batangas and the Cordillera."
              multiline
              editable={!submitting}
            />
          </Field>

          <FormRow>
            <Field label="CONTACT EMAIL">
              <FormInput
                value={email}
                onChangeText={setEmail}
                placeholder="hello@trailpartners.com"
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!submitting}
              />
            </Field>
            <Field label="PHONE">
              <FormInput
                value={phone}
                onChangeText={setPhone}
                placeholder="09xx xxx xxxx"
                keyboardType="phone-pad"
                editable={!submitting}
              />
            </Field>
          </FormRow>

          <Field label="WEBSITE (OPTIONAL)">
            <FormInput
              value={website}
              onChangeText={setWebsite}
              placeholder="https://trailpartners.com"
              autoCapitalize="none"
              editable={!submitting}
            />
          </Field>
        </>
      ) : null}

      <Field label="ORGANIZATION EVIDENCE LINK">
        <FormInput
          value={evidenceUrl}
          onChangeText={setEvidenceUrl}
          placeholder="https://..."
          autoCapitalize="none"
          editable={!submitting}
        />
      </Field>
      <Text style={styles.footnote}>
        Link to an official organization page or public registration record. Do not upload identity-document images.
      </Text>
      <Field label="REGISTRATION REFERENCE (OPTIONAL)">
        <FormInput
          value={registrationReference}
          onChangeText={setRegistrationReference}
          placeholder="Registration or organization reference"
          editable={!submitting}
        />
      </Field>
      <View style={styles.agreementContainer}>
        {reviewApplicationId ? (
          <Text style={styles.footnote}>
            Your original safety agreement remains attached to this application.
          </Text>
        ) : (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: safetyAgreed }}
            onPress={() => setSafetyAgreed((agreed) => !agreed)}
            style={styles.agreementRow}
          >
            <Ionicons
              name={safetyAgreed ? 'checkbox' : 'square-outline'}
              size={20}
              color={safetyAgreed ? PC.gold : PC.textMuted}
            />
            <Text style={styles.agreementText}>
              I agree to follow Saka&apos;s organizer safety requirements, provide accurate information, and cooperate with reports or safety reviews.
            </Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.footnote}>
        {reviewApplicationId
          ? 'Changes are available only while the application is pending.'
          : 'You can update these details any time from your dashboard.'}
      </Text>
      <Toast ref={toastRef} />
    </OrgLandscapeShell>
  );
}

function createStyles(PC: ReturnType<typeof useOrgUi>['PC']) {
  return StyleSheet.create({
  footnote: { color: PC.textFaint, fontSize: FS.micro + 1, lineHeight: 15 },
  error: { color: PC.danger, fontSize: FS.small, textAlign: 'center', lineHeight: 15 },
  agreementContainer: {
    backgroundColor: PC.bgSubtle,
    borderColor: PC.borderGold,
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  agreementRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  agreementText: {
    flex: 1,
    color: PC.textBody,
    fontSize: FS.small + 1,
    lineHeight: 16,
  },
  });
}