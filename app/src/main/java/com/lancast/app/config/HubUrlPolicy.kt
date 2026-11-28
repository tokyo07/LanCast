package com.lancast.app.config

import java.net.URI

/**
 * Política de transporte hacia el Hub. El Hub corre en HTTP plano a propósito
 * dentro de la LAN (docs/ARQUITECTURA.md sección 8.5), así que exigir https://
 * siempre dejaba sin sync en vivo ni actualización de la app. La regla es:
 * https:// se acepta siempre; http:// solo si el host es una IP literal de red
 * local (privada, loopback o link-local) -- nunca una IP pública ni un nombre
 * que haya que resolver por DNS.
 */
object HubUrlPolicy {

    private val ipv4 = Regex("""^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$""")

    fun isAllowedBaseUrl(baseUrl: String): Boolean {
        val uri = try { URI(baseUrl) } catch (e: Exception) { return false }
        return when (uri.scheme?.lowercase()) {
            "https" -> !uri.host.isNullOrBlank()
            "http" -> isLocalNetworkHost(uri.host)
            else -> false
        }
    }

    private fun isLocalNetworkHost(rawHost: String?): Boolean {
        val host = rawHost?.removePrefix("[")?.removeSuffix("]")?.lowercase() ?: return false
        if (host == "localhost") return true
        val m = ipv4.matchEntire(host)
        if (m != null) {
            val o = m.groupValues.drop(1).map { it.toInt() }
            if (o.any { it > 255 }) return false
            return o[0] == 10 ||
                o[0] == 127 ||
                (o[0] == 172 && o[1] in 16..31) ||
                (o[0] == 192 && o[1] == 168) ||
                (o[0] == 169 && o[1] == 254)
        }
        // IPv6 literal: loopback, link-local (fe80::/10) o ULA (fc00::/7)
        if (host.contains(':')) {
            return host == "::1" || host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd")
        }
        return false
    }
}
