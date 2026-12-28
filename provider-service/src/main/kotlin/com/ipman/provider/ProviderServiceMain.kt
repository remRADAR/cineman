package com.ipman.provider

import com.nuvio.app.features.streams.NativeCinemaSources
import com.nuvio.app.features.plugins.PluginRuntimeResult
import com.nuvio.app.features.plugins.PluginSubtitleResult
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.net.InetSocketAddress
import java.net.URI
import java.security.MessageDigest
import java.util.concurrent.Executors

private const val DEFAULT_PORT = 8787
private const val MAX_ID_LENGTH = 12

fun main() {
    val apiKey = System.getenv("IPMAN_PROVIDER_API_KEY")?.takeIf { it.length >= 32 }
        ?: error("IPMAN_PROVIDER_API_KEY must be set to a random value of at least 32 characters")
    val port = System.getenv("PORT")?.toIntOrNull()?.takeIf { it in 1..65535 } ?: DEFAULT_PORT
    val server = HttpServer.create(InetSocketAddress("0.0.0.0", port), 64)
    server.executor = Executors.newFixedThreadPool(12)

    server.createContext("/health") { exchange ->
        if (exchange.requestMethod != "GET") {
            exchange.respond(405, errorJson("method_not_allowed"))
        } else {
            exchange.respond(200, JSONObject().put("ok", true).put("service", "ipman-native-provider-service"))
        }
    }

    // Root descriptor and JSON 404 for unknown paths. Without this context the JDK
    // HttpServer answers "/" with a plain-text "No context found for request" 404.
    server.createContext("/") { exchange ->
        if (exchange.requestMethod != "GET") {
            exchange.respond(405, errorJson("method_not_allowed"))
        } else if (exchange.requestURI.path == "/") {
            exchange.respond(
                200,
                JSONObject()
                    .put("service", "ipman-native-provider-service")
                    .put("ok", true)
                    .put("endpoints", JSONArray().put("/health").put("/v1/providers").put("/v1/streams"))
            )
        } else {
            exchange.respond(404, errorJson("not_found"))
        }
    }

    server.createContext("/v1/providers") { exchange ->
        if (!exchange.authorized(apiKey)) {
            exchange.respond(401, errorJson("unauthorized"))
        } else if (exchange.requestMethod != "GET") {
            exchange.respond(405, errorJson("method_not_allowed"))
        } else {
            val providers = JSONArray()
            NativeCinemaSources.providers().forEach { provider ->
                providers.put(
                    JSONObject()
                        .put("id", provider.id)
                        .put("name", provider.name)
                        .put("budgetMs", provider.budgetMs)
                )
            }
            exchange.respond(200, JSONObject().put("providers", providers))
        }
    }

    server.createContext("/v1/streams") { exchange ->
        if (!exchange.authorized(apiKey)) {
            exchange.respond(401, errorJson("unauthorized"))
        } else if (exchange.requestMethod != "GET") {
            exchange.respond(405, errorJson("method_not_allowed"))
        } else {
            val params = parseQuery(exchange.requestURI)
            val tmdbId = params["tmdbId"].orEmpty()
            val mediaType = params["type"].orEmpty().lowercase()
            val season = params["season"]?.toIntOrNull()
            val episode = params["episode"]?.toIntOrNull()

            if (!tmdbId.matches(Regex("^[0-9]{1,$MAX_ID_LENGTH}$")) ||
                mediaType !in setOf("movie", "tv") ||
                (mediaType == "tv" && (season == null || episode == null || season !in 1..999 || episode !in 1..999))
            ) {
                exchange.respond(400, errorJson("invalid_query"))
                return@createContext
            }

            val results = runCatching {
                runBlocking {
                    val sources = NativeCinemaSources.providers()
                    sources.map { provider ->
                        async {
                            val streams = withTimeoutOrNull(provider.budgetMs + 2_000L) {
                                NativeCinemaSources.fetch(
                                    providerId = provider.id,
                                    tmdbId = tmdbId,
                                    mediaType = mediaType,
                                    season = season,
                                    episode = episode,
                                )
                            }.orEmpty()
                            provider.id to streams
                        }
                    }.awaitAll()
                }
            }.getOrElse {
                exchange.respond(502, errorJson("provider_lookup_failed"))
                return@createContext
            }

            val groups = JSONArray()
            results.forEach { (providerId, streams) ->
                val items = JSONArray()
                streams.forEach { items.put(it.toJson()) }
                groups.put(JSONObject().put("providerId", providerId).put("streams", items))
            }
            exchange.respond(200, JSONObject().put("tmdbId", tmdbId).put("type", mediaType).put("groups", groups))
        }
    }

    server.start()
    println("iPMAN native provider service listening on :$port")
}

private fun HttpExchange.authorized(expected: String): Boolean {
    val supplied = requestHeaders.getFirst("Authorization")
        ?.removePrefix("Bearer ")
        ?.takeIf { it != requestHeaders.getFirst("Authorization") }
        ?: requestHeaders.getFirst("X-API-Key")
        ?: return false
    return MessageDigest.isEqual(supplied.toByteArray(), expected.toByteArray())
}

private fun parseQuery(uri: URI): Map<String, String> =
    uri.rawQuery.orEmpty().split("&")
        .filter { it.isNotBlank() }
        .mapNotNull { part ->
            val pieces = part.split("=", limit = 2)
            runCatching {
                java.net.URLDecoder.decode(pieces[0], Charsets.UTF_8.name()) to
                    java.net.URLDecoder.decode(pieces.getOrElse(1) { "" }, Charsets.UTF_8.name())
            }.getOrNull()
        }.toMap()

private fun PluginRuntimeResult.toJson(): JSONObject {
    val json = JSONObject()
        .put("title", title)
        .put("url", url)
    name?.let { json.put("name", it) }
    quality?.let { json.put("quality", it) }
    size?.let { json.put("size", it) }
    language?.let { json.put("language", it) }
    provider?.let { json.put("provider", it) }
    type?.let { json.put("type", it) }
    seeders?.let { json.put("seeders", it) }
    peers?.let { json.put("peers", it) }
    infoHash?.let { json.put("infoHash", it) }
    headers?.let { map -> json.put("headers", JSONObject(map)) }
    clearKeys?.let { json.put("clearKeys", it) }
    subtitles?.let { subs -> json.put("subtitles", JSONArray().also { array -> subs.forEach { array.put(it.toJson()) } }) }
    return json
}

private fun PluginSubtitleResult.toJson(): JSONObject {
    val json = JSONObject().put("url", url).put("language", language)
    name?.let { json.put("name", it) }
    headers?.let { json.put("headers", JSONObject(it)) }
    return json
}

private fun errorJson(code: String) = JSONObject().put("error", code)

private fun HttpExchange.respond(status: Int, body: JSONObject) {
    val bytes = body.toString().toByteArray(Charsets.UTF_8)
    responseHeaders.set("Content-Type", "application/json; charset=utf-8")
    responseHeaders.set("Cache-Control", "no-store")
    responseHeaders.set("X-Content-Type-Options", "nosniff")
    sendResponseHeaders(status, bytes.size.toLong())
    responseBody.use { it.write(bytes) }
}
