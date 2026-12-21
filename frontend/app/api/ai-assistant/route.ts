import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

interface IncomingMessage {
  role: 'user' | 'assistant' | 'model';
  content: string;
}

interface PackageMeta {
  package_name: string;
  pitch_mm?: string | null;
  mounting_type?: string | null;
}

interface ComponentRecord {
  id: number | string;
  name: string;
  description?: string | null;
  tags?: string | null;
  category?: string | null;
  mpn?: string | null;
  manufacturer?: string | null;
  mounting_type?: string | null;
  pin_count?: number | null;
  datasheet_url?: string | null;
  specs?: Record<string, string> | null;
  packages?: string[];
  packageDetails?: PackageMeta[];
}

/**
 * Fast-path check: Detects if the user is asking for general catalog list
 */
function isGeneralCatalogRequest(query: string): boolean {
  const q = query.trim().toLowerCase();
  return (
    q === 'components' ||
    q === 'catalog' ||
    q.includes('what components') ||
    q.includes('list components') ||
    q.includes('show components') ||
    q.includes('all components') ||
    q.includes('available components') ||
    q.includes('components in the catalog') ||
    q.includes('browse components') ||
    q.includes('what is in the catalog') ||
    q.includes('what is available') ||
    q.includes('which components')
  );
}

/**
 * Fast-path search: Checks if query directly matches name, MPN, manufacturer,
 * mounting type, specs, tag, category, or package variant
 */
function findMatchingComponents(query: string, components: ComponentRecord[]): ComponentRecord[] {
  const q = query.toLowerCase().trim();
  const cleanQuery = q.replace(/[^a-z0-9\s.-]/gi, ' ');
  const words = cleanQuery.split(/\s+/).filter((w) => w.length >= 2);
  const stopWords = new Set([
    'what',
    'have',
    'with',
    'kicad',
    'do',
    'you',
    'the',
    'for',
    'in',
    'of',
    'me',
    'show',
    'list',
    'available',
    'component',
    'components',
    'package',
    'packages',
    'is',
    'are',
    'any',
    'part',
    'parts',
    'find',
    'pin',
    'pins',
  ]);

  return components.filter((comp) => {
    const specsText = comp.specs
      ? Object.entries(comp.specs)
          .map(([k, v]) => `${k} ${v}`)
          .join(' ')
      : '';
    const pkgText = (comp.packageDetails || [])
      .map((p) => [p.package_name, p.pitch_mm, p.mounting_type].filter(Boolean).join(' '))
      .join(' ');

    const haystack = [
      comp.name,
      comp.mpn,
      comp.manufacturer,
      comp.category,
      comp.mounting_type,
      comp.pin_count ? `${comp.pin_count} pins ${comp.pin_count}p` : '',
      comp.tags,
      comp.description,
      specsText,
      pkgText,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (
      comp.name.toLowerCase().includes(q) ||
      q.includes(comp.name.toLowerCase()) ||
      (comp.mpn && (comp.mpn.toLowerCase().includes(q) || q.includes(comp.mpn.toLowerCase()))) ||
      (pkgText && pkgText.toLowerCase().includes(q))
    ) {
      return true;
    }

    return words.some((w) => !stopWords.has(w) && haystack.includes(w));
  });
}

/**
 * Extract component IDs mentioned in the AI response text (e.g. /components/3)
 */
function extractMentionedComponents(text: string, components: ComponentRecord[]): ComponentRecord[] {
  const matches = text.match(/\/components\/(\d+)/g) || [];
  const ids = new Set(matches.map((m) => m.replace('/components/', '')));
  return components.filter((c) => ids.has(String(c.id)));
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const rawMessages: IncomingMessage[] =
      body.messages || (body.message ? [{ role: 'user', content: body.message }] : []);

    if (!rawMessages || rawMessages.length === 0) {
      return NextResponse.json({ error: 'Please provide a message or conversation history.' }, { status: 400 });
    }

    const lastUserQuery = rawMessages[rawMessages.length - 1]?.content?.trim() || '';

    // 1. Fetch live components (with graceful fallbacks if newer migrations haven't been run yet)
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder';
    const supabase = createClient(supabaseUrl, supabaseKey);

    let catalogComponents: Array<Record<string, unknown>> = [];

    const { data: proRows, error: proErr } = await supabase
      .from('components')
      .select('id, name, description, tags, category, mpn, manufacturer, mounting_type, pin_count, datasheet_url, specs')
      .order('id', { ascending: true });

    if (!proErr && proRows) {
      catalogComponents = proRows as Array<Record<string, unknown>>;
    } else {
      const { data: catRows, error: catErr } = await supabase
        .from('components')
        .select('id, name, description, tags, category')
        .order('id', { ascending: true });

      if (!catErr && catRows) {
        catalogComponents = catRows as Array<Record<string, unknown>>;
      } else {
        const { data: basicRows } = await supabase
          .from('components')
          .select('id, name, description, tags')
          .order('id', { ascending: true });
        catalogComponents = (basicRows || []) as Array<Record<string, unknown>>;
      }
    }

    // Fetch package variants with engineering fields gracefully
    const pkgDetailsByComponent = new Map<string, PackageMeta[]>();
    try {
      const { data: proPkgs, error: proPkgErr } = await supabase
        .from('component_packages')
        .select('component_id, package_name, pitch_mm, mounting_type')
        .order('id', { ascending: true });

      let rows: Array<{
        component_id: number | string;
        package_name: string;
        pitch_mm?: string | null;
        mounting_type?: string | null;
      }> | null = null;

      if (!proPkgErr && proPkgs) {
        rows = proPkgs;
      } else {
        const { data: basicPkgs, error: basicPkgErr } = await supabase
          .from('component_packages')
          .select('component_id, package_name')
          .order('id', { ascending: true });
        if (!basicPkgErr && basicPkgs) {
          rows = basicPkgs;
        }
      }

      if (rows) {
        for (const row of rows) {
          const key = String(row.component_id);
          const list = pkgDetailsByComponent.get(key) || [];
          list.push({
            package_name: row.package_name,
            pitch_mm: row.pitch_mm ?? null,
            mounting_type: row.mounting_type ?? null,
          });
          pkgDetailsByComponent.set(key, list);
        }
      }
    } catch (pkgCatchErr) {
      console.warn('[AI Assistant] component_packages fetch note:', pkgCatchErr);
    }

    const components: ComponentRecord[] = catalogComponents.map((c) => {
      const id = c.id as number | string;
      const pkgDetails = pkgDetailsByComponent.get(String(id)) || [];
      const specsRaw =
        c.specs && typeof c.specs === 'object' && !Array.isArray(c.specs)
          ? (c.specs as Record<string, string>)
          : null;

      return {
        id,
        name: String(c.name || ''),
        description: (c.description as string | null) ?? null,
        tags: (c.tags as string | null) ?? null,
        category: (c.category as string | null) || 'Other',
        mpn: (c.mpn as string | null) ?? null,
        manufacturer: (c.manufacturer as string | null) ?? null,
        mounting_type: (c.mounting_type as string | null) ?? null,
        pin_count: typeof c.pin_count === 'number' ? c.pin_count : null,
        datasheet_url: (c.datasheet_url as string | null) ?? null,
        specs: specsRaw,
        packages: pkgDetails.length > 0 ? pkgDetails.map((p) => p.package_name) : undefined,
        packageDetails: pkgDetails.length > 0 ? pkgDetails : undefined,
      };
    });

    const serializeMatch = (c: ComponentRecord) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      tags: c.tags,
      category: c.category,
      mpn: c.mpn,
      manufacturer: c.manufacturer,
      mounting_type: c.mounting_type,
      pin_count: c.pin_count,
      packages: c.packages,
    });

    // 2. FAST-PATH 1: Instant General Catalog Lookup (< 100ms)
    if (isGeneralCatalogRequest(lastUserQuery)) {
      if (components.length === 0) {
        return NextResponse.json({
          reply: 'There are currently no components published in the catalog. You can request any component at [Request Component](/request/component).',
          matchedComponents: [],
        });
      }

      return NextResponse.json({
        reply: `Here are the ${components.length} component(s) currently available in our catalog with verified KiCAD symbols (.kicad_sym) and footprints (.kicad_mod):`,
        matchedComponents: components.map(serializeMatch),
      });
    }

    // 3. FAST-PATH 2: Direct Search on Short Query (< 100ms)
    const matched = findMatchingComponents(lastUserQuery, components);
    const isDirectSearch =
      matched.length > 0 &&
      (lastUserQuery.length <= 30 ||
        /^(do you have|is there|find|search|show me|have you got|got|available)\s+/i.test(lastUserQuery));

    if (isDirectSearch) {
      const summary = matched
        .map((m) => {
          const pkgNote = m.packages && m.packages.length > 0 ? ` (${m.packages.join(', ')})` : '';
          return `[${m.name}](/components/${m.id})${pkgNote}`;
        })
        .join(', ');

      return NextResponse.json({
        reply: `Yes, we have ${summary} available in our catalog for free KiCAD download:`,
        matchedComponents: matched.map(serializeMatch),
      });
    }

    // 4. API Key Verification for General AI Questions
    const geminiApiKey = process.env.GEMINI_API_KEY;
    if (!geminiApiKey) {
      return NextResponse.json({
        reply:
          'I am the **S SQUARE ELECTRONICS AI Assistant**. You can browse verified KiCAD footprints in our [Components Catalog](/components), request missing symbols at [Request Component](/request/component), or submit custom PCB design inquiries at [Request Project Design](/request/project).',
        matchedComponents: matched.length > 0 ? matched.map(serializeMatch) : undefined,
      });
    }

    // 5. Build Compact System Instructions (Includes Full Engineering Metadata)
    const catalogSummary = components
      .map((c) => {
        const metaParts = [`ID #${c.id}`];
        if (c.mpn && c.mpn !== c.name) metaParts.push(`MPN: ${c.mpn}`);
        if (c.manufacturer) metaParts.push(`Mfr: ${c.manufacturer}`);
        if (c.category) metaParts.push(`Category: ${c.category}`);
        if (c.mounting_type && c.mounting_type !== 'Unspecified') {
          metaParts.push(`Mount: ${c.mounting_type}`);
        }
        if (c.pin_count) metaParts.push(`Pins: ${c.pin_count}`);
        if (c.datasheet_url) metaParts.push(`Datasheet: ${c.datasheet_url}`);
        if (c.specs && Object.keys(c.specs).length > 0) {
          const specList = Object.entries(c.specs)
            .slice(0, 6)
            .map(([k, v]) => `${k}=${v}`)
            .join(', ');
          metaParts.push(`Specs: ${specList}`);
        }
        if (c.packageDetails && c.packageDetails.length > 0) {
          const pkgList = c.packageDetails
            .map((p) => {
              const bits = [p.package_name];
              if (p.mounting_type) bits.push(p.mounting_type);
              if (p.pitch_mm) bits.push(`pitch ${p.pitch_mm}`);
              return bits.join(' ');
            })
            .join(' | ');
          metaParts.push(`Packages: ${pkgList}`);
        }
        return `[${c.name}](/components/${c.id}) (${metaParts.join(', ')})`;
      })
      .join('; ');

    const systemInstruction = `
You are the S SQUARE ELECTRONICS AI Assistant for S SQUARE ELECTRONICS PCB Component Hub (https://pcb-platform.vercel.app).

LIVE CATALOG:
${catalogSummary || 'None currently published.'}

CRITICAL RULES:
1. ONLY answer the specific question asked in 1 to 3 concise sentences maximum.
2. NEVER include promotional boilerplate, footers, disclaimers, or "What's included" sections.
3. NEVER use raw markdown headers (###, ##, #) or blockquotes (>). Use plain sentences or short bullet items only.
4. When mentioning an available component, format its link exactly as [Component Name](/components/{id}) and reference its MPN, specs, mounting type, pin count, datasheet URL, or packages if relevant.
5. Only provide the link to [Request Component](/request/component) if the user explicitly asks for a part NOT in our catalog.
6. Only provide the link to [Request Project Design](/request/project) if the user explicitly asks for custom PCB board design, routing, or Gerber manufacturing files.
7. If the user asks in Tanglish (Tamil + English), reply naturally and concisely in Tanglish.
    `.trim();

    // Format messages for @google/genai SDK
    const contents = rawMessages.map((m) => ({
      role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    // 6. Fast AI Call with thinkingBudget: 0 and strict timeout
    const ai = new GoogleGenAI({ apiKey: geminiApiKey });
    const preferredModel = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    const generateCall = async () => {
      try {
        const response = await ai.models.generateContent({
          model: preferredModel,
          contents,
          config: {
            systemInstruction,
            temperature: 0.2,
            maxOutputTokens: 220,
            thinkingConfig: {
              thinkingBudget: 0,
            },
          },
        });
        return response.text || '';
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('404') || msg.includes('not available') || msg.includes('gemini-2.5-flash')) {
          console.warn('[AI Assistant] Immediate fallback to gemini-flash-lite-latest...');
          const fallbackRes = await ai.models.generateContent({
            model: 'gemini-flash-lite-latest',
            contents,
            config: {
              systemInstruction,
              temperature: 0.2,
              maxOutputTokens: 220,
            },
          });
          return fallbackRes.text || '';
        }
        throw err;
      }
    };

    const timeoutPromise = new Promise<string>((_, reject) =>
      setTimeout(() => reject(new Error('AI response timeout')), 7500)
    );

    let reply = '';
    try {
      reply = await Promise.race([generateCall(), timeoutPromise]);
    } catch (raceErr) {
      console.warn('AI call timed out or failed, using fast fallback:', raceErr);
      if (lastUserQuery.toLowerCase().includes('kicad_sym') || lastUserQuery.toLowerCase().includes('symbol')) {
        reply =
          'To import `.kicad_sym` into KiCAD, open the Symbol Editor, select File > Add Symbol Library, and choose your downloaded symbol file. See our [Symbol Tutorial](/tutorial/symbol) for step-by-step guidance.';
      } else if (
        lastUserQuery.toLowerCase().includes('kicad_mod') ||
        lastUserQuery.toLowerCase().includes('footprint')
      ) {
        reply =
          'To add a `.kicad_mod` footprint, create a `.pretty` folder, place the `.kicad_mod` file inside, and add the folder via Preferences > Manage Footprint Libraries. Check our [Footprint Tutorial](/tutorial/footprint) for full steps.';
      } else if (
        lastUserQuery.toLowerCase().includes('custom') ||
        lastUserQuery.toLowerCase().includes('project') ||
        lastUserQuery.toLowerCase().includes('gerber')
      ) {
        reply =
          'You can submit your custom PCB requirements, circuit diagrams, and datasheets directly on our [Request Project Design](/request/project) page for complete layout and Gerber files.';
      } else {
        reply =
          'You can search verified KiCAD symbols and footprints in our [Components Catalog](/components) or request new parts at [Request Component](/request/component).';
      }
    }

    reply = reply
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^>\s*/gm, '')
      .replace(/###\s*What's included[\s\S]*$/i, '')
      .replace(/>\s*Need a component not listed here[\s\S]*$/i, '')
      .trim();

    const mentionedFromReply = extractMentionedComponents(reply, components);
    const combinedMatches = Array.from(
      new Map([...matched, ...mentionedFromReply].map((c) => [c.id, c])).values()
    );

    return NextResponse.json({
      reply,
      matchedComponents: combinedMatches.length > 0 ? combinedMatches.map(serializeMatch) : undefined,
    });
  } catch (err: unknown) {
    console.error('AI Assistant API error:', err);
    return NextResponse.json(
      {
        reply:
          'Please browse our [Components Catalog](/components) or submit your part inquiry at [Request Component](/request/component).',
        error: err instanceof Error ? err.message : 'Unknown AI Assistant error',
      },
      { status: 200 }
    );
  }
}
