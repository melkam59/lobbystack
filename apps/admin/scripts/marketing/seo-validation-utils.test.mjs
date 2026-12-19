import { describe, expect, it } from "vitest"
import {
  decodeHtmlEntities,
  resolveHttpUrl,
} from "./seo-validation-utils.mjs"

describe("SEO validation utilities", () => {
  it("decodes supported HTML entities exactly once", () => {
    expect(decodeHtmlEntities("&lt;Digital Construct Call Center&gt; &amp; &quot;AI&quot;")).toBe(
      '<Digital Construct Call Center> & "AI"'
    )
    expect(decodeHtmlEntities("&amp;quot;")).toBe("&quot;")
  })

  it("resolves only HTTP and HTTPS links", () => {
    const base = "https://callcenter.srv1912542.hstgr.cloud/docs/api/"

    expect(resolveHttpUrl("../pricing/", base)?.href).toBe(
      "https://callcenter.srv1912542.hstgr.cloud/docs/pricing/"
    )
    expect(resolveHttpUrl("https://docs.callcenter.srv1912542.hstgr.cloud/", base)?.href).toBe(
      "https://docs.callcenter.srv1912542.hstgr.cloud/"
    )
    expect(resolveHttpUrl("javascript:alert(1)", base)).toBeUndefined()
    expect(resolveHttpUrl("data:text/html,unsafe", base)).toBeUndefined()
    expect(resolveHttpUrl("vbscript:msgbox(1)", base)).toBeUndefined()
    expect(resolveHttpUrl("mailto:support@callcenter.srv1912542.hstgr.cloud", base)).toBeUndefined()
    expect(resolveHttpUrl("tel:+15555550123", base)).toBeUndefined()
  })
})
