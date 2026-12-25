import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  emergencyContactsService,
  type EmergencyContact,
} from '../../services/emergencyContactsService';
import Toast, { type ToastHandle } from '../Toast';
import OfflineActionModal from '../OfflineActionModal';
import { isConnectionError } from '../../services/offlineStatusService';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

interface EmergencyContactFeatureProps {
  visible: boolean;
}

function createContact(): EmergencyContact {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    name: '',
    relationship: '',
    phone: '',
  };
}

function isValidPhilippineMobile(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  return /^09\d{9}$/.test(digits) || /^639\d{9}$/.test(digits);
}

export default function EmergencyContactFeature({
  visible,
}: EmergencyContactFeatureProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [offlineAction, setOfflineAction] = useState<'load' | 'save' | null>(null);
  const toastRef = useRef<ToastHandle>(null);

  const loadContacts = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const savedContacts = await emergencyContactsService.load();
      setContacts(savedContacts);
      setHasLoaded(true);
      setOfflineAction(null);
    } catch (error) {
      if (isConnectionError(error)) {
        setOfflineAction('load');
      } else {
        setOfflineAction(null);
        setLoadError(error instanceof Error ? error.message : 'Could not load emergency contacts.');
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible && !hasLoaded) {
      void loadContacts();
    }
  }, [visible, hasLoaded, loadContacts]);

  const updateContact = (
    id: string,
    field: 'name' | 'relationship' | 'phone',
    value: string,
  ) => {
    setContacts((current) =>
      current.map((contact) =>
        contact.id === id ? { ...contact, [field]: value } : contact,
      ),
    );
  };

  const moveContact = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= contacts.length) return;
    setContacts((current) => {
      const reordered = [...current];
      [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
      return reordered;
    });
  };

  const saveContacts = async () => {
    const normalizedContacts = contacts.map((contact) => ({
      ...contact,
      name: contact.name.trim(),
      relationship: contact.relationship.trim(),
      phone: contact.phone.trim(),
    }));
    const incompleteContact = normalizedContacts.find(
      (contact) => !contact.name || !contact.phone,
    );
    if (incompleteContact) {
      toastRef.current?.show({
        type: 'error',
        title: 'Contact details required',
        message: 'Enter a name and phone number for each contact.',
      });
      return;
    }
    if (normalizedContacts.some((contact) => !isValidPhilippineMobile(contact.phone))) {
      toastRef.current?.show({
        type: 'error',
        title: 'Invalid phone number',
        message: 'Enter a complete Philippine mobile number starting with 09 or +639.',
      });
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      await emergencyContactsService.save(normalizedContacts);
      setContacts(normalizedContacts);
      setOfflineAction(null);
      toastRef.current?.show({
        type: 'success',
        title: 'Contacts saved',
        message: 'Your emergency contacts are saved to your account.',
      });
    } catch (error) {
      if (isConnectionError(error)) {
        setOfflineAction('save');
      } else {
        setOfflineAction(null);
        setSaveError(error instanceof Error ? error.message : 'Could not save emergency contacts.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const callContact = async (phone: string) => {
    try {
      await Linking.openURL(`tel:${phone.trim()}`);
    } catch {
      toastRef.current?.show({
        type: 'error',
        title: 'Unable to call',
        message: 'This device could not open the phone dialer.',
      });
    }
  };

  if (!visible) return null;

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <View style={styles.headingCopy}>
          <Text style={styles.title}>Emergency contacts</Text>
          <Text style={styles.subtitle}>
            Admins can view these details to assist in emergencies. Contacts are not alerted automatically.
          </Text>
        </View>
        <TouchableOpacity
          style={styles.addButton}
          onPress={() => setContacts((current) => [...current, createContact()])}
          disabled={isLoading || isSaving}
          accessibilityRole="button"
          accessibilityLabel="Add emergency contact"
        >
          <Ionicons name="add" size={16} color={colors.background} />
          <Text style={styles.addButtonText}>Add</Text>
        </TouchableOpacity>
      </View>

      {loadError ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{loadError}</Text>
          <TouchableOpacity onPress={loadContacts} disabled={isLoading}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {saveError ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{saveError}</Text>
        </View>
      ) : null}
      <OfflineActionModal
        visible={offlineAction !== null}
        message={offlineAction === 'save'
          ? 'Emergency contacts are saved to your account. Connect to the internet and try saving again.'
          : 'Your emergency contacts need an internet connection to load.'}
        retrying={isLoading || isSaving}
        onRetry={() => {
          if (offlineAction === 'save') {
            void saveContacts();
          } else {
            void loadContacts();
          }
        }}
        onDismiss={() => setOfflineAction(null)}
      />
      <Toast ref={toastRef} topOffset={10} widthRatio={0.82} />

      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.helperText}>Loading your contacts…</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {contacts.length === 0 ? (
            <Text style={styles.emptyText}>
              No emergency contacts yet. Add someone you trust to reach in an emergency.
            </Text>
          ) : (
            contacts.map((contact, index) => {
              const phoneIsComplete = isValidPhilippineMobile(contact.phone);
              return (
                <View key={contact.id} style={styles.contactCard}>
                  <View style={styles.contactTopRow}>
                    <View style={styles.orderBadge}>
                      <Text style={styles.orderText}>{index + 1}</Text>
                    </View>
                    <Text style={styles.orderHint}>Contact order</Text>
                    <View style={styles.orderControls}>
                      <TouchableOpacity
                        onPress={() => moveContact(index, -1)}
                        disabled={index === 0 || isSaving}
                        style={styles.iconButton}
                        accessibilityRole="button"
                        accessibilityLabel={`Move contact ${index + 1} up`}
                      >
                        <Ionicons
                          name="chevron-up"
                          size={15}
                          color={index === 0 ? colors.textFaint : colors.text}
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => moveContact(index, 1)}
                        disabled={index === contacts.length - 1 || isSaving}
                        style={styles.iconButton}
                        accessibilityRole="button"
                        accessibilityLabel={`Move contact ${index + 1} down`}
                      >
                        <Ionicons
                          name="chevron-down"
                          size={15}
                          color={index === contacts.length - 1 ? colors.textFaint : colors.text}
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() =>
                          setContacts((current) => current.filter((item) => item.id !== contact.id))
                        }
                        disabled={isSaving}
                        style={styles.iconButton}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove contact ${index + 1}`}
                      >
                        <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <TextInput
                    value={contact.name}
                    onChangeText={(value) => updateContact(contact.id, 'name', value)}
                    placeholder="Name"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                    editable={!isSaving}
                    accessibilityLabel={`Contact ${index + 1} name`}
                  />
                  <TextInput
                    value={contact.relationship}
                    onChangeText={(value) => updateContact(contact.id, 'relationship', value)}
                    placeholder="Relationship or role (optional)"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                    editable={!isSaving}
                    accessibilityLabel={`Contact ${index + 1} relationship or role`}
                  />
                  <View style={styles.phoneRow}>
                    <TextInput
                      value={contact.phone}
                      onChangeText={(value) => updateContact(contact.id, 'phone', value)}
                      placeholder="Phone number"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        styles.phoneInput,
                        contact.phone.trim()
                          ? phoneIsComplete
                            ? styles.phoneInputValid
                            : styles.phoneInputInvalid
                          : undefined,
                      ]}
                      keyboardType="phone-pad"
                      editable={!isSaving}
                      accessibilityLabel={`Contact ${index + 1} phone number`}
                    />
                    <TouchableOpacity
                      onPress={() => void callContact(contact.phone)}
                      disabled={!phoneIsComplete}
                      style={[styles.callButton, !phoneIsComplete && styles.disabledButton]}
                      accessibilityRole="button"
                      accessibilityLabel={`Call ${contact.name || `contact ${index + 1}`}`}
                    >
                      <Ionicons name="call-outline" size={13} color={colors.background} />
                      <Text style={styles.callButtonText}>Call</Text>
                    </TouchableOpacity>
                  </View>
                  {contact.phone.trim() ? (
                    <Text style={phoneIsComplete ? styles.phoneValidText : styles.phoneErrorText}>
                      {phoneIsComplete
                        ? '✓ Valid Philippine mobile number'
                        : 'Enter a complete number starting with 09 or +639.'}
                    </Text>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      <View style={styles.footer}>
        <Text style={styles.footerHint}>Contact order is used as your personal call priority.</Text>
        <TouchableOpacity
          onPress={saveContacts}
          disabled={isLoading || isSaving || !hasLoaded}
          style={[styles.saveButton, (isLoading || isSaving || !hasLoaded) && styles.disabledButton]}
        >
          {isSaving ? <ActivityIndicator size="small" color={colors.background} /> : null}
          <Text style={styles.saveButtonText}>{isSaving ? 'Saving…' : 'Save contacts'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, minHeight: 0 },
    heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 5 },
    headingCopy: { flex: 1 },
    title: { color: colors.text, fontSize: 14, fontWeight: '700' },
    subtitle: { color: colors.textMuted, fontSize: 10, lineHeight: 14, marginTop: 3 },
    addButton: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 },
    addButtonText: { color: colors.background, fontSize: 11, fontWeight: '700' },
    errorBox: { marginHorizontal: 10, marginBottom: 5, padding: 8, borderRadius: 8, backgroundColor: colors.dangerSubtle, gap: 5 },
    errorText: { color: colors.danger, fontSize: 10 },
    retryText: { color: colors.accent, fontSize: 10, fontWeight: '700' },
    loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
    helperText: { color: colors.textMuted, fontSize: 11 },
    list: { flex: 1 },
    listContent: { paddingHorizontal: 10, paddingVertical: 5, gap: 8 },
    emptyText: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, paddingVertical: 16, textAlign: 'center' },
    contactCard: { gap: 6, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
    contactTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    orderBadge: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSubtle },
    orderText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
    orderHint: { flex: 1, color: colors.textMuted, fontSize: 10 },
    orderControls: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    iconButton: { padding: 4 },
    input: { minHeight: 34, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 7, borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSubtle, color: colors.text, fontSize: 11 },
    phoneInputValid: { borderColor: colors.successBorder },
    phoneInputInvalid: { borderColor: colors.dangerBorder, shadowColor: colors.danger, shadowOpacity: 0.35, shadowRadius: 4 },
    phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    phoneInput: { flex: 1 },
    phoneValidText: { color: colors.success, fontSize: 9, paddingHorizontal: 2 },
    phoneErrorText: { color: colors.danger, fontSize: 9, paddingHorizontal: 2 },
    callButton: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 7, backgroundColor: colors.accent },
    callButtonText: { color: colors.background, fontSize: 10, fontWeight: '700' },
    footer: { paddingHorizontal: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: colors.borderSubtle, gap: 6 },
    footerHint: { color: colors.textMuted, fontSize: 9 },
    saveButton: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.accent },
    saveButtonText: { color: colors.background, fontSize: 11, fontWeight: '700' },
    disabledButton: { opacity: 0.45 },
  });
}
