package com.lancast.app.config

/** Un video que el Hub Local asignó a esta pantalla. */
data class RemoteVideoConfig(
    val id: String,
    val remoteUrl: String,
    /** sha256 del archivo, calculado por el Hub al subirlo -- null si el Hub no lo mandó. */
    val sha256: String?,
)
