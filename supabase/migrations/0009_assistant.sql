-- School documents, the assistant's search, and questions passed to the office.

create function public.add_document(p_school uuid, p_actor uuid, p_title text, p_content text, p_status public.document_status, p_chunks jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare doc uuid;
begin
  if btrim(p_title) = '' or btrim(p_content) = '' or coalesce(jsonb_array_length(p_chunks), 0) = 0 then
    raise exception 'A document needs a title and words';
  end if;
  insert into public.documents (school_id, title, content, status) values (p_school, btrim(p_title), p_content, p_status) returning id into doc;
  insert into public.doc_chunks (document_id, chunk, embedding)
    select doc, c ->> 'chunk', (c ->> 'embedding')::extensions.vector(768) from jsonb_array_elements(p_chunks) c;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Parent communication', 'Document added: ' || btrim(p_title));
  return doc;
end $$;

create function public.archive_document(p_school uuid, p_actor uuid, p_document uuid) returns boolean language plpgsql set search_path = '' as $$
declare name text;
begin
  update public.documents set status = 'archived' where id = p_document and school_id = p_school and status = 'approved' returning title into name;
  if name is null then return false; end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Parent communication', 'Document archived: ' || name);
  return true;
end $$;

-- The only thing the assistant can read: approved parts of this school's documents.
create function public.match_chunks(p_school uuid, p_embedding extensions.vector(768), p_count int)
returns table (title text, chunk text) language sql stable set search_path = '' as $$
  select d.title, c.chunk from public.doc_chunks c join public.documents d on d.id = c.document_id
  where d.school_id = p_school and d.status = 'approved' and c.embedding is not null
  order by c.embedding operator(extensions.<=>) p_embedding limit least(p_count, 10)
$$;

create function public.save_question(p_guardian uuid, p_text text, p_answer text, p_sources text[], p_outcome public.question_outcome)
returns uuid language plpgsql set search_path = '' as $$
declare question uuid; school uuid; who text;
begin
  select f.school_id, g.name into strict school, who from public.guardians g join public.families f on f.id = g.family_id where g.id = p_guardian;
  insert into public.questions (guardian_id, text, answer, source_titles, outcome) values (p_guardian, p_text, p_answer, p_sources, p_outcome) returning id into question;
  if p_outcome <> 'answered' then
    insert into public.audit_log (school_id, department, text) values (school, 'Parent communication',
      case p_outcome when 'sensitive' then 'Question passed to a person (sensitive): ' else 'Question passed to the office: ' end || who);
  end if;
  return question;
end $$;

create function public.handle_question(p_school uuid, p_actor uuid, p_question uuid) returns boolean language plpgsql set search_path = '' as $$
declare who text;
begin
  update public.questions q set handled_at = now() from public.guardians g join public.families f on f.id = g.family_id
    where q.id = p_question and g.id = q.guardian_id and f.school_id = p_school and q.outcome <> 'answered' and q.handled_at is null returning g.name into who;
  if who is null then return false; end if;
  insert into public.audit_log (school_id, actor_id, department, text) values (p_school, p_actor, 'Parent communication', 'Question marked handled: ' || who);
  return true;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('add_document', 'archive_document', 'match_chunks', 'save_question', 'handle_question') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
