plugins {
    id("com.android.application")
}

android {
    namespace = "com.meowpack.webwrapper"
    compileSdk = __COMPILE_SDK__

    defaultConfig {
        applicationId = "__APPLICATION_ID__"
        minSdk = __MIN_SDK__
        targetSdk = __TARGET_SDK__
        versionCode = __VERSION_CODE__
        versionName = "__VERSION_NAME__"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
        }
    }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }

    packaging {
        resources {
            excludes += setOf("META-INF/*.kotlin_module")
        }
    }
}
