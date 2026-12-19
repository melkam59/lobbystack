-- Amharic is a caller language now. It gets the default agent's name and the
-- channel rule titles that defaultAgentName and channelRuleTitle in
-- @callcenter/shared have. Each function keeps the rest of its list.
CREATE OR REPLACE FUNCTION app.default_agent_name(p_locale text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE lower(split_part(replace(btrim(p_locale), '_', '-'), '-', 1))
    WHEN 'en' THEN 'Default agent'
    WHEN 'fr' THEN 'Agent par défaut'
    WHEN 'es' THEN 'Agente predeterminado'
    WHEN 'sr' THEN 'Podrazumevani agent'
    WHEN 'de' THEN 'Standard-Agent'
    WHEN 'pt' THEN 'Agente padrão'
    WHEN 'it' THEN 'Agente predefinito'
    WHEN 'nl' THEN 'Standaardagent'
    WHEN 'pl' THEN 'Domyślny agent'
    WHEN 'tr' THEN 'Varsayılan asistan'
    WHEN 'vi' THEN 'Trợ lý mặc định'
    WHEN 'tl' THEN 'Default na assistant'
    WHEN 'fil' THEN 'Default na assistant'
    WHEN 'sv' THEN 'Standardagent'
    WHEN 'ru' THEN 'Агент по умолчанию'
    WHEN 'uk' THEN 'Агент за замовчуванням'
    WHEN 'am' THEN 'ነባሪ ረዳት'
    ELSE 'Default agent'
  END
$$;
REVOKE ALL ON FUNCTION app.default_agent_name(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.default_agent_name(text) TO callcenter_app, callcenter_worker;

CREATE OR REPLACE FUNCTION app.channel_rule_title(p_channel text, p_default_locale text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
  WITH titles (locale, voice, sms, web_chat, instagram) AS (
    VALUES
      ('en', 'On calls', 'In texts', 'In website chat', 'On Instagram'),
      ('fr', 'Pendant les appels', 'Par texto', 'Dans le chat du site', 'Sur Instagram'),
      ('es', 'En las llamadas', 'Por SMS', 'En el chat del sitio web', 'En Instagram'),
      ('sr', 'U pozivima', 'U SMS porukama', 'U četu na sajtu', 'Na Instagramu'),
      ('de', 'Bei Anrufen', 'Per SMS', 'Im Website-Chat', 'Auf Instagram'),
      ('pt', 'Nas ligações', 'Por SMS', 'No chat do site', 'No Instagram'),
      ('it', 'Nelle chiamate', 'Via SMS', 'Nella chat del sito', 'Su Instagram'),
      ('nl', 'Bij gesprekken', 'Via sms', 'In de websitechat', 'Op Instagram'),
      ('pl', 'Podczas rozmów', 'W SMS-ach', 'W czacie na stronie', 'Na Instagramie'),
      ('tr', 'Aramalarda', 'SMS''lerde', 'Web sitesi sohbetinde', 'Instagram''da'),
      ('vi', 'Trong cuộc gọi', 'Trong tin nhắn SMS', 'Trong khung chat trên website', 'Trên Instagram'),
      ('tl', 'Sa mga tawag', 'Sa mga text', 'Sa chat ng website', 'Sa Instagram'),
      ('sv', 'I samtal', 'I sms', 'I webbchatten', 'På Instagram'),
      ('ru', 'Во время звонков', 'В SMS', 'В чате на сайте', 'В Instagram'),
      ('uk', 'Під час дзвінків', 'В SMS', 'У чаті на сайті', 'В Instagram'),
      ('am', 'በስልክ ጥሪዎች', 'በጽሑፍ መልእክቶች', 'በድረ ገጽ ውይይት', 'በኢንስታግራም')
  ),
  wanted AS (
    SELECT CASE lower(split_part(replace(btrim(coalesce(p_default_locale, '')), '_', '-'), '-', 1))
      WHEN 'fil' THEN 'tl'
      ELSE lower(split_part(replace(btrim(coalesce(p_default_locale, '')), '_', '-'), '-', 1))
    END AS locale
  )
  SELECT CASE p_channel
      WHEN 'voice' THEN coalesce(title.voice, english.voice)
      WHEN 'sms' THEN coalesce(title.sms, english.sms)
      WHEN 'web_chat' THEN coalesce(title.web_chat, english.web_chat)
      ELSE coalesce(title.instagram, english.instagram)
    END
  FROM titles AS english
  CROSS JOIN wanted
  LEFT JOIN titles AS title ON title.locale = wanted.locale
  WHERE english.locale = 'en'
$$;
