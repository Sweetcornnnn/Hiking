drop policy if exists "Applicants can edit pending organization review applications"
  on public.organization_review_applications;
create policy "Applicants can edit pending organization review applications"
  on public.organization_review_applications
  for update to authenticated
  using (
    applicant_user_id = auth.uid()
    and status = 'pending'
    and exists (
      select 1
      from public.organization_members member
      where member.organization_id = organization_review_applications.organization_id
        and member.user_id = auth.uid()
        and member.status = 'active'
        and member.role = 'manager'
    )
    and exists (
      select 1
      from public.organizations organization
      where organization.id = organization_review_applications.organization_id
        and organization.is_verified is false
        and organization.review_status = 'pending'
    )
  )
  with check (
    applicant_user_id = auth.uid()
    and status = 'pending'
    and reviewer_id is null
    and reviewed_at is null
    and review_notes is null
    and identity_verified_at is null
    and organization_evidence_verified_at is null
    and exists (
      select 1
      from public.organization_members member
      where member.organization_id = organization_review_applications.organization_id
        and member.user_id = auth.uid()
        and member.status = 'active'
        and member.role = 'manager'
    )
    and exists (
      select 1
      from public.organizations organization
      where organization.id = organization_review_applications.organization_id
        and organization.is_verified is false
        and organization.review_status = 'pending'
    )
  );

grant update (organization_evidence_url, registration_reference)
  on public.organization_review_applications to authenticated;
