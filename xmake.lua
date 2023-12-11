set_languages("cxx17")
add_requires("vcpkg::osgearth")
if is_plat("windows") then -- for MSVC
    add_cxflags("/utf-8")
    add_ldflags("/subsystem:console")
end

-- manual configuration
local PYTHON_PATH = "D:/Python/"

target("SandBox")
    add_rules("qt.application")
    set_targetdir("build")
    add_defines("QT_MESSAGELOGCONTEXT")
    add_packages("vcpkg::osgearth")

    add_files("src/*.h")
    add_files("src/*.cpp")
    add_files("src/*.ui")
    add_files("src/common/*.h")
    add_files("src/common/*.cpp")

    add_includedirs(PYTHON_PATH .. "include")
    add_linkdirs(PYTHON_PATH .. "libs")

    add_frameworks("QtWidgets")
    add_frameworks("QtCharts")
    add_frameworks("QtSql")
